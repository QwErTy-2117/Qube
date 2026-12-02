/**
 * Pi Harness for Qube — authoritative agent execution harness.
 *
 * Responsibilities (single owner):
 * - Agent creation, configuration, validation
 * - Tool discovery & injection (Pi tools + permission gating)
 * - Model resolution via ProviderStore
 * - Streaming execution (Vercel AI SDK streamText -> UIMessageStream)
 * - Lifecycle: interrupt/cancel, timeout, concurrent guard, graceful shutdown, resource cleanup
 * - Error propagation & persistence hooks
 *
 * This is the ONLY production harness. Codex harness (lib/codex/harness.ts) is deprecated
 * and must not be on the production path.
 */

import { buildPiSystemPrompt } from "./system-prompt";
import { resolveSessionRole, type SessionRole } from "./session-role";
import { formatProviderError } from "./provider-errors";

export { formatProviderError };
import { providerStore } from "./provider-store";
import { createPiModelClient, createPiModelClientForRequest } from "./model-client";
import { closeMcpClients } from "./mcp";
import { assembleTools } from "./tool-assembly";
import { wireModel } from "./model-wiring";
import { compactionChunk, overflowCompaction, preflightCompaction, type CompactionNotify } from "./turn-compaction";
import {
  maxSilentRounds,
  maxGoalRounds,
  maxStalledGoalRounds,
  maxGoalErrorRounds,
  maxInheritedGoalRounds,
  getIncompleteTodos,
  hasUnfinishedGoals,
  findLastTodoSnapshot,
  buildContinuationNudge,
  buildIdleContinueNudge,
  buildRecoveryNudge,
  extractToolError,
  goalProgressSignature,
  shouldContinueGoals,
  shouldIdleContinue,
  shouldRecoverContinue,
  type TodoSnapshotItem,
} from "./continuation";
import type { McpServerConfig } from "./mcp-store";
import type { SkillConfig } from "@/lib/skills/types";
import {
  beginRun,
  findReplayableResult,
  finishRun,
  heartbeatRun,
  isMutatingToolName,
  loadRun,
  recordEvidence,
  recordFileTouched,
  setRunTodos,
  sweepOrphanRuns,
  toolFinished,
  toolJournalKey,
  toolStarted,
  type ResumeInfo,
} from "@/lib/agent/execution-ledger";
import { buildVerificationNudge, formatUnverifiedNote, verifyCompletion, type VerificationResult } from "@/lib/agent/completion-verifier";
import {
  createTraceId,
  logEvent,
  logModelUsage,
  logVerification,
  startSpan,
} from "@/lib/agent/observability";
import {
  estimateModelMessagesTokens,
  estimateTokens,
  estimateToolDefinitionsTokens,
  recordContextCalibration,
} from "./context-budget";
import { getWorkspacePath } from "@/lib/middleware/workspace";
import { boundToolOutput } from "./tool-output";
import { computeRoundLimit, maxConcurrentRuns, maxStepsPerRound, maxVerificationRounds } from "./execution-limits";

export type PiConfig = {
  messages: Array<Record<string, unknown>>;
  threadId?: string;
  modelName?: string;
  customSystemPrompt?: string;
  temperature?: number;
  reasoningEffort?: string;
  request?: Request;
  /** The current user request, passed to the invisible action reviewer. */
  userRequest?: string;
  mcpServers?: McpServerConfig[];
  instanceId?: string;
  skills?: SkillConfig[];
  userName?: string;
  userAbout?: string;
  memoryEnabled?: boolean;
  /**
   * Which session this run is. The main session is the user's conversation and
   * answers only what they asked there; a secondary session carries background
   * work and never reaches the user directly. Defaults to `main`.
   */
  sessionRole?: SessionRole;
};

export function resolveMemoryEnabled(_explicit?: boolean): boolean {
  // Memory is always on.
  return true;
}

/**
 * Turn raw provider errors into actionable messages.
 *
 * Key insight: listing /models succeeding does NOT mean chat will work —
 * /models checks the key, chat checks quota/billing/workspace/endpoint.
 * Classify by status/type so users get the right fix instead of a raw dump.
 */
// ---------- Lifecycle ownership ----------

type ActiveRun = {
  threadId: string;
  modelName: string;
  abortController: AbortController;
  timeoutId?: ReturnType<typeof setTimeout>;
  startedAt: number;
};

const activeRuns = new Map<string, ActiveRun>();
const MAX_CONCURRENT_RUNS = maxConcurrentRuns();

// Graceful shutdown: abort all active runs on process termination (Node server)
// Guard for Next.js edge / multiple registrations
let shutdownHookInstalled = false;
function installShutdownHooks() {
  if (shutdownHookInstalled) return;
  shutdownHookInstalled = true;
  const shutdown = () => {
    console.log(`[pi-harness] Graceful shutdown: aborting ${activeRuns.size} active runs`);
    for (const [tid, run] of activeRuns.entries()) {
      try {
        run.abortController.abort(new Error("Server shutdown"));
        if (run.timeoutId) clearTimeout(run.timeoutId);
        console.log(`[pi-harness] Aborted run ${tid}`);
      } catch {}
    }
    activeRuns.clear();
  };
  try {
    process.on("SIGTERM" as any, shutdown);
    process.on("SIGINT" as any, shutdown);
    process.on("beforeExit" as any, shutdown);
  } catch {}
}
installShutdownHooks();

function validatePiConfig(config: PiConfig): void {
  if (!config.messages || !Array.isArray(config.messages)) {
    throw new Error("Invalid PiConfig: messages must be an array");
  }
  if (config.messages.length === 0) {
    throw new Error("Invalid PiConfig: messages is empty");
  }
  if (config.temperature !== undefined) {
    const t = config.temperature;
    if (typeof t !== "number" || Number.isNaN(t) || t < 0 || t > 2) {
      throw new Error(`Invalid temperature: ${t} (must be 0-2)`);
    }
  }
  if (config.threadId !== undefined && typeof config.threadId !== "string") {
    throw new Error("Invalid threadId: must be string");
  }
  // threadId format lenient but log if suspicious
  if (config.threadId && config.threadId.length > 512) {
    throw new Error("Invalid threadId: too long");
  }
}

function resolveModelName(config: PiConfig): string {
  let effectiveModel = config.modelName || "";
  if (!effectiveModel) {
    try {
      const def = providerStore.getDefaultModelId();
      if (def) effectiveModel = def;
    } catch {}
  }
  if (!effectiveModel) {
    throw new Error("No model configured: set modelName or configure a default provider model");
  }
  return effectiveModel;
}

function resolveSkills(config: PiConfig): SkillConfig[] {
  if (Array.isArray(config.skills) && config.skills.length > 0) return config.skills;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { skillStore } = require("@/lib/skills/store") as typeof import("@/lib/skills/store");
    return skillStore.getAll();
  } catch {
    return [];
  }
}

function buildPiSystemPromptWithCustom(
  custom?: string,
  opts?: { skills?: SkillConfig[]; connectors?: string[]; userName?: string; userAbout?: string; role?: SessionRole }
): string {
  const base = buildPiSystemPrompt({
    skills: opts?.skills || [],
    connectors: opts?.connectors || [],
    userName: opts?.userName,
    userAbout: opts?.userAbout,
    role: opts?.role,
  });
  if (!custom || !custom.trim()) return base;
  return `${base}\n\n## Custom Instructions\n\n${custom}`;
}

// ---------- Main execution ----------

export async function runPiHarness(writer: any, config: PiConfig): Promise<void> {
  const threadId = config.threadId || `pi_thread_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const startedAt = Date.now();

  // 1) Validate config (initialization failure handling)
  try {
    validatePiConfig(config);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[pi-harness] Config validation failed [${threadId}]:`, msg);
    try {
      const id = `pi-config-error-${Date.now()}`;
      writer.write({ type: "text-start", id } as any);
      writer.write({ type: "text-delta", id, delta: `Configuration error: ${msg}` } as any);
      writer.write({ type: "text-end", id } as any);
    } catch {}
    throw e;
  }

  // 2) Resolve model (handles invalid configuration, missing provider)
  let effectiveModel: string;
  try {
    effectiveModel = resolveModelName(config);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[pi-harness] Model resolution failed [${threadId}]:`, msg);
    try {
      const id = `pi-model-error-${Date.now()}`;
      writer.write({ type: "text-start", id } as any);
      writer.write({ type: "text-delta", id, delta: `Model error: ${msg}\n\nOpen Settings → Model and select a configured model, or add a provider.` } as any);
      writer.write({ type: "text-end", id } as any);
    } catch {}
    throw e;
  }

  // 3) Concurrency: steer-while-running — same thread can be steered without a new UI.
  // If a run is already active on this thread, treat the new request as a steer
  // (user sent a follow-up while the agent is working). Abort the prior run
  // gracefully and let the new one start with the latest messages (which include
  // the steer). This keeps the UX as one chat thread, no harness rewrite.
  if (activeRuns.has(threadId)) {
    console.log(`[pi-harness] Steering active run [${threadId}] — aborting prior turn for new messages`);
    try {
      const prev = activeRuns.get(threadId)!;
      prev.abortController.abort(new Error("Steered by new user message"));
      if (prev.timeoutId) clearTimeout(prev.timeoutId);
    } catch {}
    // Brief yield so the prior writer can settle before we claim the slot.
    await new Promise((r) => setTimeout(r, 120));
    // If still present (race), force clear — the new turn owns the thread now.
    if (activeRuns.has(threadId)) {
      try { activeRuns.delete(threadId); } catch {}
    }
    // Steer stays silent: nothing is written to the transcript. The new
    // turn's own tool activity already signals progress, and injected
    // "Steered — …" text would persist in history as chat clutter.
  }
  if (activeRuns.size >= MAX_CONCURRENT_RUNS) {
    const err = new Error(`Concurrent run limit exceeded (${MAX_CONCURRENT_RUNS} active). Try again shortly.`);
    console.warn(`[pi-harness] Global concurrency limit [${threadId}]:`, err.message);
    try {
      const id = `pi-concurrency-${Date.now()}`;
      writer.write({ type: "text-start", id } as any);
      writer.write({ type: "text-delta", id, delta: err.message } as any);
      writer.write({ type: "text-end", id } as any);
    } catch {}
    throw err;
  }

  // 4) Durable run record: sweeps stale runs, returns a one-time resume
  // notice when the previous execution died, and enables idempotent replay
  // of file mutations across restarts.
  let resumeInfo: ResumeInfo | undefined;
  try {
    void sweepOrphanRuns().catch(() => {});
    const started = await beginRun({ threadId, modelName: effectiveModel });
    resumeInfo = started.resume;
    if (resumeInfo) {
      console.log(`[pi-harness] Resuming interrupted run [${threadId}] previous=${resumeInfo.runId}`);
    }
  } catch (e: any) {
    console.warn("[pi-harness] Execution ledger start failed (non-fatal):", e?.message || String(e));
  }
  const traceId = createTraceId();
  const runSpan = startSpan(threadId, "pi.run", { model: effectiveModel }, traceId);
  const heartbeatId = setInterval(() => {
    void heartbeatRun(threadId);
  }, 15_000);
  try {
    (heartbeatId as any).unref?.();
  } catch {}

  // 5) Set up cancellation / timeout / interruption
  const abortController = new AbortController();
  // Wire external request abort (client disconnect / cancellation)
  let externalAbortHandler: (() => void) | null = null;
  if (config.request?.signal) {
    const sig = config.request.signal as AbortSignal;
    if (sig.aborted) {
      abortController.abort(new Error("Request aborted before Pi start"));
    } else {
      externalAbortHandler = () => {
        console.log(`[pi-harness] External abort signal [${threadId}]`);
        abortController.abort(new Error("Client cancelled request"));
      };
      try {
        sig.addEventListener("abort", externalAbortHandler, { once: true });
      } catch {}
    }
  }

  // Timeout handling: default 5 min, env override, per-run configurable via config? Not in PiConfig yet, use env
  // Rolling per-round timeout, not a whole-run cap: it is re-armed every time
  // a goal continuation proves the run is still working.
  const timeoutMs = parseInt(process.env.PI_HARNESS_TIMEOUT_MS || "300000", 10);
  // Absolute ceiling for timeout extensions. Goal continuation extends the
  // rolling timeout so a healthy multi-round run is not killed mid-plan, but
  // the whole run still has a hard wall clock.
  const maxTotalMs = (() => {
    const n = parseInt(process.env.PI_HARNESS_MAX_TOTAL_MS || "3600000", 10);
    return Number.isFinite(n) && n > 0 ? n : 3_600_000;
  })();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let runEntry: ActiveRun | undefined;
  const armTimeout = () => {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return;
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      console.warn(`[pi-harness] Timeout after ${timeoutMs}ms [${threadId}]`);
      abortController.abort(new Error(`Pi run timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    // Keep the cancellable run entry pointing at the live timer so
    // cancelPiRun/shutdown clears the armed timeout, not a stale one.
    if (runEntry) runEntry.timeoutId = timeoutId;
  };
  armTimeout();
  // Called by the goal-continuation loop: the run is demonstrably making
  // progress (it produced a round that still has open goals), so grant it
  // another timeout window instead of stopping while goals are unfinished.
  const extendRunTimeout = () => {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return;
    if (abortController.signal.aborted) return;
    if (Date.now() - startedAt + timeoutMs > maxTotalMs) return;
    armTimeout();
  };

  runEntry = {
    threadId,
    modelName: effectiveModel,
    abortController,
    timeoutId,
    startedAt,
  };
  activeRuns.set(threadId, runEntry);
  console.log(`[pi-harness] Starting Pi run [${threadId}] model=${effectiveModel} concurrency=${activeRuns.size}`);

  // Ensure cleanup in all exit paths (deterministic resource cleanup)
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timeoutId) clearTimeout(timeoutId);
    try { clearInterval(heartbeatId); } catch {}
    if (externalAbortHandler && config.request?.signal) {
      try {
        (config.request.signal as AbortSignal).removeEventListener("abort", externalAbortHandler);
      } catch {}
    }
    activeRuns.delete(threadId);
    console.log(`[pi-harness] Cleaned run [${threadId}] duration=${Date.now() - startedAt}ms active=${activeRuns.size}`);
  };

  // Handle AbortSignal abort as explicit Pi interruption (stream interruption)
  abortController.signal.addEventListener?.(
    "abort",
    () => {
      console.log(`[pi-harness] Abort event [${threadId}]:`, (abortController.signal as any).reason ?? "no reason");
    },
    { once: true }
  );

  try {
    const outcome = await runPiWithVercel(
      writer,
      {
        ...config,
        threadId,
        modelName: effectiveModel,
        resumeNotice: resumeInfo?.notice,
        traceId,
        extendTimeout: extendRunTimeout,
      },
      abortController.signal,
    );
    if (abortController.signal.aborted) {
      await finishRun(threadId, "cancelled", { error: String((abortController.signal as any).reason?.message || "Aborted") });
      await runSpan.end("cancelled");
    } else if (outcome?.verification?.checked && !outcome.verification.complete) {
      // The model stopped, but independent checks say the work is not done.
      // Record it as interrupted so the next run resumes from real state
      // instead of pretending the task completed.
      const reasons = outcome.verification.reasons.join("; ").slice(0, 800);
      await finishRun(threadId, "interrupted", { error: `Completion unverified: ${reasons}` });
      await runSpan.end("error", { verification: "unverified", reasons: reasons.slice(0, 300) });
    } else {
      await finishRun(threadId, "completed");
      await heartbeatRun(threadId);
      await runSpan.end("ok");
    }
  } catch (e: any) {
    // Distinguish cancellation vs timeout vs init failure vs tool/stream failure
    const isAbort =
      e?.name === "AbortError" ||
      /aborted|cancelled|shutdown|AbortError/i.test(e?.message || String(e)) ||
      abortController.signal.aborted;

    if (isAbort) {
      const reason = (abortController.signal as any).reason?.message || e?.message || "Cancelled";
      const isTimeout = /timed out/i.test(reason);
      console.warn(`[pi-harness] Run ${isTimeout ? "timeout" : "cancelled"} [${threadId}]:`, reason);
      await finishRun(threadId, isTimeout ? "failed" : "cancelled", { error: reason });
      await runSpan.end("cancelled", { reason, timeout: isTimeout });
      try {
        const id = `pi-${isTimeout ? "timeout" : "cancel"}-${Date.now()}`;
        writer.write({ type: "text-start", id } as any);
        writer.write({
          type: "text-delta",
          id,
          delta: isTimeout ? `Request timed out after ${timeoutMs}ms: ${reason}` : `Cancelled: ${reason}`,
        } as any);
        writer.write({ type: "text-end", id } as any);
      } catch {}
      // Don't rethrow timeout as unhandled — writer already informed; throw to signal upstream if needed
      if (isTimeout) throw new Error(reason);
      return;
    }

    // Agent initialization failures or tool execution failures already surfaced via writer in inner function;
    // but ensure we log and propagate explicitly
    const msg = e?.message || String(e);
    console.error(`[pi-harness] Run failed [${threadId}]:`, msg.slice(0, 1000));
    await finishRun(threadId, "failed", { error: msg });
    await runSpan.end("error", { error: msg.slice(0, 500) });
    // If inner didn't write, ensure error visible
    try {
      // Heuristic: if nothing was written, writer will have no text; try to emit error text
      const id = `pi-error-${Date.now()}`;
      writer.write({ type: "text-start", id } as any);
      writer.write({ type: "text-delta", id, delta: `Pi execution error: ${msg.slice(0, 2000)}` } as any);
      writer.write({ type: "text-end", id } as any);
    } catch {}
    throw e;
  } finally {
    cleanup();
  }
}

async function runPiWithVercel(
  writer: any,
  config: PiConfig & {
    threadId: string;
    modelName: string;
    resumeNotice?: string;
    traceId?: string;
    /** Extends the run's rolling timeout while goals are still being worked. */
    extendTimeout?: () => void;
  },
  signal: AbortSignal,
): Promise<{ verification: VerificationResult | null; sawError: boolean }> {
  const { streamText } = await import("ai");
  const sessionRole = resolveSessionRole(config.sessionRole);

  // Skills + connectors resolve before prompt build (progressive disclosure)
  const skills = resolveSkills(config);
  let connectorNames: string[] = [];
  try {
    const { getConnectedToolkits, resolveComposioUserId } = await import("@/lib/connectors/composio");
    connectorNames = await getConnectedToolkits(resolveComposioUserId(config.instanceId)).catch(() => [] as string[]);
  } catch {}

  // Build system prompt (preserves custom instructions)
  let systemPrompt = buildPiSystemPromptWithCustom(config.customSystemPrompt, {
    skills,
    connectors: connectorNames,
    userName: config.userName,
    userAbout: config.userAbout,
    role: sessionRole,
  });

  // Repository-local guidance (AGENTS.md / CLAUDE.md / .qube rules), bounded
  // and cached. It is user-provided project context, not a system override.
  try {
    const { loadProjectInstructions } = await import("./project-instructions");
    const project = await loadProjectInstructions(getWorkspacePath());
    if (project.block) systemPrompt += `\n\n${project.block}`;
  } catch (e: any) {
    console.warn("[pi-harness] Project instructions load failed (non-fatal):", e?.message || String(e));
  }

  // One-time resume notice from the execution ledger. Bounded, verified
  // history — the model is told to check the real state before continuing.
  if (config.resumeNotice) {
    systemPrompt += `\n\n## Resumed execution state\n${config.resumeNotice}`;
  }

  // Memory recall (under the hood): relevant memories + past-chat index.
  // Non-fatal by design — an empty context simply means nothing recalled yet.
  // Skipped entirely when long-term memory is disabled in Advanced settings.
  const memoryEnabled = resolveMemoryEnabled(config.memoryEnabled);
  if (memoryEnabled) {
    try {
      const { buildMemoryContext } = await import("./memory-context");
      const memCtx = await buildMemoryContext(
        config.messages as Array<Record<string, unknown>>,
        config.threadId,
        { role: sessionRole },
      );
      if (memCtx) systemPrompt += `\n\n${memCtx}`;
    } catch (e: any) {
      console.warn("[pi-harness] Memory recall failed (non-fatal):", e?.message || String(e));
    }
  }

  // Rakazo parity: open scratchpad items as bounded <scratchpad_open> context
  // (data, not instructions) so open work survives turns without bloating.
  try {
    const { readScratchpad } = await import("./scratchpad");
    const { formatScratchpadOpen } = await import("./prompt-context");
    const raw = await readScratchpad(config.threadId).catch(() => null);
    if (raw && raw.trim()) {
      const items = raw
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => /^\s*[-*]\s*\[[ xX]?\]/u.test(l) || /^\s*[-*]\s+/u.test(l))
        .slice(0, 40)
        .map((line, i) => ({
          id: `s${i + 1}`,
          title: line.replace(/^\s*[-*]\s*(\[[ xX]?\]\s*)?/u, "").slice(0, 160) || line.slice(0, 160),
          notes: "",
          status: /\[x\]/iu.test(line) ? "done" : "open",
        }))
        .filter((it) => it.status !== "done");
      const block = formatScratchpadOpen(items);
      if (block) systemPrompt += `\n\n${block}`;
    }
  } catch {}

  // Model client and the options that ride with every call. See model-wiring.ts:
  // the providerOptions key is the SDK's name, not Qube's provider id, and the
  // prompt-cache key must be stable per conversation.
  let model: any;
  let providerOptions: Record<string, Record<string, string>> = {};
  try {
    const wiring = wireModel({
      modelName: config.modelName,
      reasoningEffort: config.reasoningEffort,
      request: config.request,
      threadId: config.threadId,
    });
    model = wiring.model;
    providerOptions = wiring.providerOptions;
  } catch (e: any) {
    console.error("[pi-harness] Model client init failed:", e.message);
    throw e;
  }

  // Tools for this run: the base set is fatal if it fails; connectors, MCP,
  // computer use and the kernel layer on best-effort. See tool-assembly.ts.
  const assembled = await assembleTools({
    threadId: config.threadId,
    modelName: config.modelName,
    request: config.request,
    userRequest: config.userRequest,
    instanceId: config.instanceId,
    mcpServers: config.mcpServers,
    memoryEnabled,
    writer,
  });
  const tools = assembled.tools;
  const mcpClients = assembled.mcpClients;
  if (assembled.connectorNames.length > 0) connectorNames = assembled.connectorNames;
  if (assembled.resumeContext) systemPrompt += `\n\n${assembled.resumeContext}`;

  // Silent goal continuation: observe the latest TodoWrite snapshot and the
  // most recent tool failure so that when a turn ends with unfinished goals,
  // the harness can nudge the model (via a server-side-only message, never
  // shown in the UI) to recover and keep working.
  // The transcript remains the store — this is just an in-run observer.
  // Seed from history first: a plan created in an earlier turn is still the
  // user's open checklist, so the run must continue it instead of stopping.
  let lastTodoSnapshot: TodoSnapshotItem[] | null = findLastTodoSnapshot(config.messages);
  // Was the plan recovered from prior history rather than written this run?
  // The nudge wording differs so the model can honestly drop abandoned work.
  let planInherited = !!lastTodoSnapshot;
  if (!lastTodoSnapshot && config.resumeNotice) {
    // Resuming an interrupted run: the ledger keeps the last plan even when
    // the client history was compacted. Only used for an actual resume — a
    // finished run's todos are history, not current work.
    try {
      const ledger = await loadRun(config.threadId);
      const stored = Array.isArray(ledger?.todos) ? (ledger!.todos as TodoSnapshotItem[]) : null;
      if (stored && stored.length > 0) lastTodoSnapshot = stored;
    } catch {}
  }
  if (lastTodoSnapshot) {
    console.log(
      `[pi-harness] Continuing plan [${config.threadId}] — ${getIncompleteTodos(lastTodoSnapshot).length} item(s) unfinished`,
    );
  }
  let lastToolError: string | null = null;
  // Latest error of the CURRENT round only. Verification judges the round that
  // just ended, so an error from round 3 must not fail a run that recovered and
  // finished at round 30.
  let roundToolError: string | null = null;
  let toolCallTotal = 0;
  let successfulToolCalls = 0;
  // Did THIS run do real work? Used to gate inheriting a historical plan:
  // a Plan recovered from history only continues when the current turn is
  // actually working, never for a plain answer that left an old checklist open.
  let runWorkSignals = 0;
  const filesTouched: string[] = [];
  const SELF_BOUNDED = new Set(["read_file", "read_tool_output", "list_directory", "run_command"]);
  try {
    for (const [toolName, toolDef] of Object.entries(tools as Record<string, any>)) {
      const origExecute = (toolDef as any)?.execute;
      if (typeof origExecute !== "function") continue;
      (toolDef as any).execute = async (...args: any[]) => {
        const startedAt = Date.now();
        const input = args?.[0];
        let writeAheadKey: string | null = null;
        runWorkSignals++;
        try {
          if (toolName === "TodoWrite" && input && Array.isArray(input.todos)) {
            lastTodoSnapshot = input.todos as TodoSnapshotItem[];
            planInherited = false;
            void setRunTodos(config.threadId, lastTodoSnapshot);
          }
        } catch {}

        // Idempotent replay: a file mutation from an interrupted run with the
        // same arguments returns its recorded result instead of writing twice.
        try {
          const replay = await findReplayableResult(config.threadId, toolName, input);
          if (replay) {
            toolCallTotal++;
            successfulToolCalls++;
            void logEvent({
              threadId: config.threadId,
              type: "tool_replay",
              status: "success",
              metadata: { tool: toolName, key: replay.key },
            });
            return replay.result;
          }
        } catch {}

        try {
          if (isMutatingToolName(toolName)) {
            writeAheadKey = await toolStarted(config.threadId, toolName, input, toolJournalKey(toolName, input));
          }
          const out = await (origExecute as (...a: any[]) => unknown)(...args);
          // Single source of truth for "did this tool call fail" (see
          // extractToolError): covers MCP isError, Pi JSON errors, and the
          // kernel's repeat-block/deny shapes, so a blocked repeat or a
          // denied action feeds recovery instead of looking clean.
          const err = extractToolError(toolName, out);
          lastToolError = err;
          roundToolError = err;
          toolCallTotal++;
          if (!err) successfulToolCalls++;
          if (!err) {
            try {
              const parsed = typeof out === "string" ? JSON.parse(out) : null;
              if (parsed?.path && (toolName === "write_file" || toolName === "edit_file")) {
                filesTouched.push(String(parsed.path));
                void recordFileTouched(config.threadId, String(parsed.path));
                void recordEvidence(config.threadId, "file_written", `${toolName}: ${parsed.path} (${parsed.size ?? "?"} bytes)`);
              }
              if (toolName === "run_command" && parsed?.exitCode === 0) {
                void recordEvidence(config.threadId, "command_ok", `${String(input?.command || "command").slice(0, 200)} (exit 0)`);
              }
              if (toolName === "delete_file" && parsed?.path) {
                void recordEvidence(config.threadId, "file_deleted", String(parsed.path));
              }
            } catch {}
          }
          if (writeAheadKey) {
            const preview = typeof out === "string" ? out.slice(0, 4_000) : JSON.stringify(out ?? "").slice(0, 4_000);
            void toolFinished(config.threadId, toolName, writeAheadKey, { ok: !err, result: preview, durationMs: Date.now() - startedAt });
          }
          if (toolCallTotal % 5 === 0) void heartbeatRun(config.threadId, { iterations: toolCallTotal });
          void logEvent({
            threadId: config.threadId,
            type: "tool_exec",
            status: err ? "error" : "success",
            latencyMs: Date.now() - startedAt,
            metadata: { tool: toolName, chars: typeof out === "string" ? out.length : undefined, error: err?.slice(0, 300) },
          });
          const bounded =
            typeof out === "string" && !SELF_BOUNDED.has(toolName)
              ? (await boundToolOutput(config.threadId, toolName, out)).text
              : out;
          return bounded;
        } catch (e: any) {
          const msg = e instanceof Error ? e.message : String(e);
          lastToolError = `${toolName}: ${msg.slice(0, 400)}`;
          roundToolError = lastToolError;
          toolCallTotal++;
          if (writeAheadKey) {
            void toolFinished(config.threadId, toolName, writeAheadKey, { ok: false, result: msg.slice(0, 1_000), durationMs: Date.now() - startedAt });
          }
          void logEvent({
            threadId: config.threadId,
            type: "tool_exec",
            status: "error",
            latencyMs: Date.now() - startedAt,
            metadata: { tool: toolName, error: msg.slice(0, 300) },
          });
          throw e;
        }
      };
    }
  } catch {}

  // Ensure MCP clients are closed when streaming ends or aborts — attach to signal and finally
  const closeMcp = async () => {
    // Snapshot open browser tabs FIRST: MCP teardown closes the agent's
    // pages, and the snapshot restores them next launch (stored session).
    try {
      const { snapshotBrowserTabs } = await import("@/lib/browser/tabs");
      await snapshotBrowserTabs();
    } catch {}
    if (mcpClients.length > 0) {
      try {
        await closeMcpClients(mcpClients);
        console.log(`[pi-harness] Closed ${mcpClients.length} MCP clients for ${config.threadId}`);
      } catch (e) {
        console.warn("[pi-harness] MCP close error:", e);
      }
    }
  };
  // Close on abort
  signal.addEventListener?.("abort", () => { void closeMcp(); }, { once: true });

  // Context compaction (preflight). See turn-compaction.ts: it returns the
  // messages and prompt to use, plus whether the transcript needs a marker.
  let activeUiMessages = config.messages as Array<Record<string, unknown>>;
  const notifyCompaction = (info: CompactionNotify) => {
    try {
      writer.write(compactionChunk(info) as any);
    } catch {}
  };
  let estimatedPromptTokens = 0;
  let toolTokensEstimate = 0;
  const preflight = await preflightCompaction({
    messages: activeUiMessages,
    threadId: config.threadId,
    systemPrompt,
    modelName: config.modelName,
    request: config.request,
    tools: tools as Record<string, unknown>,
  });
  systemPrompt = preflight.systemPrompt;
  activeUiMessages = preflight.messages;
  estimatedPromptTokens = preflight.estimatedPromptTokens;
  toolTokensEstimate = preflight.toolTokensEstimate;
  const contextWindowTokens = preflight.contextWindowTokens;
  if (preflight.notify) notifyCompaction(preflight.notify);

  // Convert UIMessages to model messages (session recovery: full history provided)
  const { convertToModelMessages } = await import("ai");
  const toModelMessages = async (uiMessages: Array<Record<string, unknown>>): Promise<any> => {
    try {
      return await convertToModelMessages(uiMessages as any);
    } catch (e: any) {
      console.warn("[pi-harness] convertToModelMessages failed, using raw messages:", e.message);
      return uiMessages;
    }
  };

  // Check abort before starting stream (cancellation edge)
  if (signal.aborted) {
    throw new DOMException("Aborted before Pi stream start", "AbortError");
  }

  // Stream to writer with interruption handling. Up to 2 attempts: a provider
  // context-overflow error triggers one aggressive compaction + retry.
  // Separately, when a turn ends with unfinished TodoWrite goals, silent
  // server-side-only nudges (never shown in the UI) continue the work.
  let sawError = false;
  let roundError = false;
  let toolCallCount = 0;
  let reader: ReadableStreamDefaultReader<any> | null = null;
  let overflowRetried = false;
  let silentRounds = 0;
  let completionVerification: VerificationResult | null = null;
  const silentBudget = maxSilentRounds();
  // Goal continuation has its own, larger budget: an unfinished TodoWrite plan
  // must keep the agent working instead of being cut off by the small
  // stall/recovery budget. Stall, error and total budgets keep it bounded.
  const goalBudget = maxGoalRounds();
  const goalStallLimit = maxStalledGoalRounds();
  const goalErrorLimit = maxGoalErrorRounds();
  const inheritedGoalBudget = maxInheritedGoalRounds();
  let goalRounds = 0;
  let stalledGoalRounds = 0;
  let consecutiveGoalErrors = 0;
  let goalProgressMarker = "";
  let verificationRounds = 0;
  const verificationBudget = maxVerificationRounds();
  const stepBudget = maxStepsPerRound();
  // Hard ceiling on rounds: initial + one overflow retry + silent budget +
  // goal budget + verification budget + slack. Guarantees the outer loop is
  // bounded even if every continuation path somehow keeps returning.
  const roundLimit = computeRoundLimit(silentBudget, verificationBudget, goalBudget);
  // Server-side-only continuation history: this round's assistant/tool
  // messages plus the silent nudge. Never merged into activeUiMessages
  // (the client-visible history), so the nudge stays invisible in the UI.
  let pendingNudge: Array<Record<string, unknown>> = [];
  // A long goal run appends one round of messages per continuation. Keep that
  // history bounded so round 30 does not overflow the context window: drop the
  // oldest rounds once it grows past a fraction of the model window. The
  // continuation nudge re-states the remaining goals, so nothing actionable is
  // lost — only old tool chatter.
  const continuationBudgetTokens = Math.max(8_000, Math.floor(contextWindowTokens * 0.35));
  const appendContinuation = (roundMessages: Array<Record<string, unknown>>, nudge: string) => {
    pendingNudge = [...pendingNudge, ...roundMessages, { role: "user", content: nudge } as Record<string, unknown>];
    if (pendingNudge.length > 8 && estimateModelMessagesTokens(pendingNudge) > continuationBudgetTokens) {
      // Trim whole rounds from the front until the estimate fits, then start
      // at a user turn: a tool result without its tool call is an invalid
      // message sequence for most providers. Every continuation ends with a
      // user nudge, so such a boundary always exists.
      let cut = 0;
      while (
        cut < pendingNudge.length - 1 &&
        estimateModelMessagesTokens(pendingNudge.slice(cut)) > continuationBudgetTokens
      ) {
        cut++;
      }
      while (cut < pendingNudge.length - 1 && (pendingNudge[cut] as any)?.role !== "user") cut++;
      pendingNudge = pendingNudge.slice(cut);
    }
  };

  try {
    for (let attempt = 0; ; attempt++) {
      if (attempt > roundLimit) {
        console.warn(
          `[pi-harness] Round limit (${roundLimit}) reached [${config.threadId}] — stopping to avoid an unbounded loop`,
        );
        // Never let a safety stop look like a verified completion.
        completionVerification = {
          checked: true,
          complete: false,
          reasons: [`round limit (${roundLimit}) reached before completion could be verified`],
          evidence: [],
        };
        break;
      }
      roundError = false;
      roundToolError = null;
      const baseMessages = await toModelMessages(activeUiMessages);
      const modelMessages = [...baseMessages, ...pendingNudge];
      // Estimate what this round actually sends (system + tools + messages)
      // so provider prompt tokens can calibrate the estimator.
      estimatedPromptTokens =
        estimateTokens(systemPrompt) +
        toolTokensEstimate +
        estimateModelMessagesTokens(modelMessages);

      let result: any;
      try {
        result = streamText({
          model,
          system: systemPrompt,
          messages: modelMessages as any,
          maxRetries: 2,
          abortSignal: signal,
          stopWhen: async ({ steps }: { steps: any[] }) => steps.length >= stepBudget,
          temperature: config.temperature !== undefined ? config.temperature : 0.3,
          ...(Object.keys(providerOptions).length > 0 ? { providerOptions } : {}),
          tools: tools as any,
        });
      } catch (e: any) {
        const { isContextOverflowError } = await import("./compaction").catch(() => ({ isContextOverflowError: () => false as boolean }));
        if (isContextOverflowError(e) && !overflowRetried) {
          overflowRetried = true;
          console.warn(`[pi-harness] streamText overflow [${config.threadId}] — compacting + retrying`);
          const recovered = await recoverFromOverflow(activeUiMessages);
          if (recovered) continue;
        }
        console.error("[pi-harness] streamText init failed:", e.message);
        throw e;
      }

      const uiStream = result.toUIMessageStream({ originalMessages: activeUiMessages as any } as any) as ReadableStream<any>;
      reader = uiStream.getReader();
      let attemptOverflow = false;
      // Did THIS round produce visible assistant text? If so the turn is a
      // real answer and must not be re-run as an "idle" continuation.
      let producedText = false;

      while (true) {
        // Check abort between chunks
        if (signal.aborted) {
          throw new DOMException("Pi run aborted during streaming", "AbortError");
        }
        const { done, value } = await reader.read();
        if (done) break;

        // Count tool invocations so the post-task learning pass can gate on real effort.
        const chunkType = (value as any)?.type;
        if (
          chunkType === "tool-input-start" ||
          chunkType === "dynamic-tool-input-start" ||
          chunkType === "tool-call" ||
          chunkType === "dynamic-tool-call"
        ) {
          toolCallCount++;
        }
        if (chunkType === "text-delta" && typeof (value as any)?.delta === "string" && (value as any).delta.length > 0) {
          producedText = true;
        }

        // Surface error chunks as visible text (preserve UI contract)
        if (chunkType === "error") {
          const errText = (value as any).errorText || "An error occurred";
          const { isContextOverflowError } = await import("./compaction").catch(() => ({ isContextOverflowError: () => false as boolean }));
          if (isContextOverflowError(errText) && !overflowRetried) {
            // Don't surface the overflow as chat text — compact + retry instead.
            attemptOverflow = true;
            try {
              await reader.cancel();
            } catch {}
            break;
          }
          sawError = true;
          roundError = true;
          const hint = formatProviderError(errText, config.modelName);
          const id = `pi-error-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`;
          try {
            writer.write({ type: "text-start", id } as any);
            writer.write({ type: "text-delta", id, delta: hint } as any);
            writer.write({ type: "text-end", id } as any);
          } catch (writeErr) {
            // Streaming interruption: writer write failed (client disconnected)
            console.warn("[pi-harness] Writer write failed (stream interruption):", (writeErr as Error).message);
            throw new Error(`Streaming interrupted: ${(writeErr as Error).message}`);
          }
          continue;
        }

        try {
          writer.write(value);
        } catch (writeErr: any) {
          console.warn("[pi-harness] Writer write failed mid-stream [", config.threadId, "]:", writeErr.message);
          // Streaming interruption — propagate as cancellation vs error based on signal
          if (signal.aborted) {
            throw new DOMException("Writer interruption due to abort", "AbortError");
          }
          throw new Error(`Streaming interrupted: ${writeErr.message}`);
        }
      }

      // Provider usage is the ground truth for prompt size. Log it and fold
      // the estimated/actual ratio into the per-thread calibration (EWMA) so
      // compaction thresholds track the real tokenizer instead of chars/4.
      if (!attemptOverflow && !signal.aborted) {
        try {
          const usage = await Promise.resolve((result as any)?.usage);
          if (usage) {
            const promptTokens = Number(usage.inputTokens ?? usage.promptTokens ?? 0);
            const completionTokens = Number(usage.outputTokens ?? usage.completionTokens ?? 0);
            const totalTokens = Number(usage.totalTokens ?? (promptTokens + completionTokens));
            const cachedInputTokens = Number(
              usage.cachedInputTokens ?? usage.cachedInputTokenCount ?? usage.cacheReadInputTokens ?? 0,
            );
            // Some gateways (OpenRouter, custom OpenAI-compatible proxies)
            // return a real USD cost alongside usage. Prefer it over list-price
            // math; otherwise the UI hides cost entirely when no price data is
            // configured.
            const rawCost =
              (usage as any)?.cost ??
              (usage as any)?.totalCost ??
              (usage as any)?.raw?.cost ??
              (result as any)?.providerMetadata?.openrouter?.usage?.cost;
            const reportedCost = Number(rawCost);
            let calibrationFactor: number | undefined;
            if (promptTokens > 0) {
              calibrationFactor = await recordContextCalibration(
                config.threadId,
                estimatedPromptTokens,
                promptTokens,
              );
            }
            void logModelUsage(config.threadId, {
              promptTokens: promptTokens || undefined,
              completionTokens: completionTokens || undefined,
              totalTokens: totalTokens || undefined,
              cachedInputTokens: cachedInputTokens || undefined,
              estimatedTokens: estimatedPromptTokens || undefined,
              calibrationFactor,
              ...(Number.isFinite(reportedCost) && reportedCost >= 0 ? { cost: reportedCost } : {}),
              model: config.modelName,
              round: attempt + 1,
            });
          }
        } catch {
          // Usage is telemetry only — never fail a run over it.
        }
      }

      if (attemptOverflow && !overflowRetried) {
        overflowRetried = true;
        console.warn(`[pi-harness] Context overflow [${config.threadId}] — compacting + retrying`);
        const recovered = await recoverFromOverflow(activeUiMessages);
        if (recovered) continue;
      }

      // Silent goal continuation: the turn ended but TodoWrite goals are
      // unfinished. Append this round's messages plus a silent nudge
      // (server-side only — never written to the UI stream) and run another
      // round so the agent finishes all goals within the same turn.
      //
      // This path has its OWN budget (goalBudget), much larger than the
      // stall/failure-recovery budget: a visible answer does not end the turn
      // while items remain open. It stays bounded by three independent
      // guards — total goal rounds, consecutive rounds with zero progress,
      // and consecutive surfaced errors.
      const goalsUnfinished = hasUnfinishedGoals(lastTodoSnapshot);
      if (goalsUnfinished) {
        const signature = goalProgressSignature(lastTodoSnapshot, successfulToolCalls);
        if (signature !== goalProgressMarker) {
          goalProgressMarker = signature;
          stalledGoalRounds = 0;
        } else {
          stalledGoalRounds++;
        }
        if (roundError) consecutiveGoalErrors++;
        else consecutiveGoalErrors = 0;
      }
      // An inherited plan gets a small budget until the model re-writes
      // TodoWrite (which proves the work is current, not stale history).
      const effectiveGoalBudget = planInherited ? Math.min(goalBudget, inheritedGoalBudget) : goalBudget;
      if (
        shouldContinueGoals({
          hasUnfinished: goalsUnfinished,
          rounds: goalRounds,
          budget: effectiveGoalBudget,
          stalledRounds: stalledGoalRounds,
          stallLimit: goalStallLimit,
          consecutiveErrors: consecutiveGoalErrors,
          errorLimit: goalErrorLimit,
          aborted: signal.aborted,
          hasRunWork: runWorkSignals > 0,
        })
      ) {
        const incomplete = getIncompleteTodos(lastTodoSnapshot);
        let roundMessages: Array<Record<string, unknown>> = [];
        try {
          const response = await result?.response;
          if (response && Array.isArray((response as any).messages)) {
            roundMessages = (response as any).messages as Array<Record<string, unknown>>;
          }
        } catch {}
        appendContinuation(roundMessages, buildContinuationNudge(incomplete, lastToolError, { inherited: planInherited }));
        goalRounds++;
        // Keep the run alive while the plan is still being worked: a fixed
        // 5-minute wall clock was stopping long but healthy runs mid-goal.
        config.extendTimeout?.();
        console.log(
          `[pi-harness] Goal continuation ${goalRounds}/${effectiveGoalBudget}${planInherited ? " (inherited)" : ""} [${config.threadId}] — ${incomplete.length} goal(s) unfinished, stalled=${stalledGoalRounds}/${goalStallLimit}, errors=${consecutiveGoalErrors}/${goalErrorLimit}`
        );
        continue;
      }
      if (goalsUnfinished && runWorkSignals > 0) {
        const why = signal.aborted
          ? "run aborted"
          : goalRounds >= effectiveGoalBudget
            ? `goal round budget exhausted (${effectiveGoalBudget}${planInherited ? ", inherited plan" : ""})`
            : stalledGoalRounds >= goalStallLimit
              ? `no progress for ${stalledGoalRounds} consecutive round(s)`
              : consecutiveGoalErrors > goalErrorLimit
                ? `${consecutiveGoalErrors} consecutive error round(s)`
                : "goal continuation stopped";
        console.warn(
          `[pi-harness] Goal continuation stopped [${config.threadId}] — ${why}; ${getIncompleteTodos(lastTodoSnapshot).length} goal(s) still unfinished`
        );
      }
      // Failure recovery: the turn ran tools and ended right after one
      // FAILED, with no TodoWrite plan to trigger the goal path above
      // (typical for demos / ad-hoc browser runs — the model narrates the
      // failure and quits). Nudge once per failure: lastToolError is
      // consumed here, so a NEW failure is required to nudge again.
      // Gate on the CURRENT round, not the whole run: an error recovered in an
      // earlier round must not disable recovery for the rest of the turn.
      if (!roundError && !signal.aborted && !hasUnfinishedGoals(lastTodoSnapshot) && shouldRecoverContinue({ toolCallCount, lastError: lastToolError, silentRounds, budget: silentBudget })) {
        const err = String(lastToolError);
        lastToolError = null;
        let roundMessages: Array<Record<string, unknown>> = [];
        try {
          const response = await result?.response;
          if (response && Array.isArray((response as any).messages)) {
            roundMessages = (response as any).messages as Array<Record<string, unknown>>;
          }
        } catch {}
        appendContinuation(roundMessages, buildRecoveryNudge(err));
        silentRounds++;
        console.log(
          `[pi-harness] Failure recovery continuation ${silentRounds}/${silentBudget} [${config.threadId}] — ${err.slice(0, 120)}`
        );
        continue;
      }
      // Stall recovery only: if the round produced NEITHER tool calls NOR
      // visible text, the model ended with nothing actionable — nudge it
      // once to act. A round that already spoke (greetings, direct answers,
      // Q&A) IS the answer, so it must never be re-run: previously any
      // tool-less turn was re-continued up to the silent budget, which
      // streamed the same reply many times for a simple "hi".
      if (!roundError && !signal.aborted && shouldIdleContinue({ toolCallCount, producedText, silentRounds, budget: silentBudget })) {
        appendContinuation([], buildIdleContinueNudge(silentRounds));
        silentRounds++;
        console.log(`[pi-harness] Idle stall recovery ${silentRounds}/${silentBudget} [${config.threadId}] — no text or tools produced`);
        continue;
      }

      // Programmatic completion gate. A turn is not complete because the model
      // says so: todos, successful tool calls, the last error and the files
      // claimed on disk are checked independently. Pure Q&A turns (no tools,
      // todos or files) are "not checked" and pass straight through.
      // An inherited checklist only counts as current work when this run
      // actually worked on it. Otherwise an old, abandoned plan would fail the
      // completion gate (and trigger correction rounds) on an unrelated reply.
      const verificationTodos = planInherited && runWorkSignals === 0 ? null : lastTodoSnapshot;
      const verification = await verifyCompletion({
        todos: verificationTodos,
        toolCalls: toolCallTotal,
        successfulToolCalls,
        producedText,
        // Judge the round that just finished: an error recovered in an earlier
        // round must not mark a long, ultimately successful run unverified.
        sawError: roundError,
        lastToolError: roundToolError,
        filesTouched,
      });
      completionVerification = verification;
      void logVerification(config.threadId, verification);
      if (verification.checked) {
        try {
          writer.write({
            type: "data-verification",
            data: {
              checked: true,
              complete: verification.complete,
              reasons: verification.reasons.slice(0, 6),
            },
          } as any);
        } catch {}
        if (verification.complete) {
          void recordEvidence(config.threadId, "task_verified", verification.evidence.join("; ").slice(0, 600));
        } else {
          void recordEvidence(
            config.threadId,
            "verification_failed",
            verification.reasons.join("; ").slice(0, 600),
          );
        }
      }
      if (verification.checked && !verification.complete && !roundError && !signal.aborted) {
        if (verificationRounds < verificationBudget) {
          verificationRounds++;
          let roundMessages: Array<Record<string, unknown>> = [];
          try {
            const response = await result?.response;
            if (response && Array.isArray((response as any).messages)) {
              roundMessages = (response as any).messages as Array<Record<string, unknown>>;
            }
          } catch {}
          appendContinuation(roundMessages, buildVerificationNudge(verification));
          console.log(
            `[pi-harness] Completion verification failed ${verificationRounds}/${verificationBudget} [${config.threadId}] — ${verification.reasons.slice(0, 3).join("; ").slice(0, 240)}`
          );
          continue;
        }
        // Retry budget exhausted: never silently claim success. Put the
        // unverified note in the visible answer and keep the ledger honest.
        try {
          const id = `pi-verify-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`;
          writer.write({ type: "text-start", id } as any);
          writer.write({ type: "text-delta", id, delta: `\n\n${formatUnverifiedNote(verification)}` } as any);
          writer.write({ type: "text-end", id } as any);
        } catch {}
        console.warn(
          `[pi-harness] Completion unverified after ${verificationBudget} retry round(s) [${config.threadId}] — ${verification.reasons.slice(0, 3).join("; ").slice(0, 240)}`
        );
      }
      break;
    }

    async function recoverFromOverflow(
      uiMessages: Array<Record<string, unknown>>,
    ): Promise<boolean> {
      const recovered = await overflowCompaction({
        messages: uiMessages,
        threadId: config.threadId,
        systemPrompt,
        modelName: config.modelName,
        request: config.request,
        tools: tools as Record<string, unknown>,
        toolTokensEstimate,
      });
      if (!recovered) return false;
      systemPrompt = recovered.systemPrompt;
      activeUiMessages = recovered.messages;
      estimatedPromptTokens = recovered.estimatedPromptTokens;
      toolTokensEstimate = recovered.toolTokensEstimate;
      if (recovered.notify) notifyCompaction(recovered.notify);
      return true;
    }
  } catch (e: any) {
    // Distinguish tool execution failures vs transport/stream failures
    const isAbort =
      e?.name === "AbortError" ||
      signal.aborted ||
      /aborted|cancelled/i.test(e?.message || String(e));

    if (isAbort) {
      console.log(`[pi-harness] Streaming aborted [${config.threadId}]`);
      throw e; // propagate as abort to outer
    }

    // Tool failures already handled via error chunks; for unexpected failures, emit text
    const msg = e?.message || String(e);
    const hint = formatProviderError(msg, config.modelName, true);
    const id = `pi-stream-error-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`;
    try {
      writer.write({ type: "text-start", id } as any);
      writer.write({ type: "text-delta", id, delta: hint } as any);
      writer.write({ type: "text-end", id } as any);
    } catch {}
    console.error("[pi-harness] Pi stream failed:", msg.slice(0, 1000));
    throw e;
  } finally {
    try {
      await reader?.cancel().catch(() => {});
    } catch {}
    try {
      reader?.releaseLock();
    } catch {}
    // Ensure MCP clients are closed even if stream succeeded/failed/aborted
    try {
      await closeMcp();
    } catch {}
    // Verify that if we saw only errors, we already emitted text; ensure stream not empty
    if (sawError) {
      console.log(`[pi-harness] Completed with errors surfaced [${config.threadId}]`);
    }
    // Deterministic background observation (under the hood, fire-and-forget, non-fatal)
    // Skipped when long-term memory is disabled — nothing new is learned.
    if (memoryEnabled) {
      try {
        const { extractAndSaveMemories } = await import("./memory-context");
        extractAndSaveMemories(config.messages as Array<Record<string, unknown>>, config.threadId);
      } catch {}
      // Post-task learning pass (§§4,22): generalize, persist, skill-extract,
      // evaluate proactivity. Fire-and-forget, bounded, never blocks response.
      try {
        const lastUser = [...(config.messages as any[])].reverse().find((m: any) => m.role === "user");
        const textOf = (m: any): string => {
          try {
            const parts = m?.parts || m?.content;
            if (Array.isArray(parts)) return parts.map((p: any) => p?.text || "").join(" ").slice(0, 800);
            return typeof parts === "string" ? parts.slice(0, 800) : "";
          } catch { return ""; }
        };
        const userText = lastUser ? textOf(lastUser) : "";
        if (userText && userText.trim().length >= 8 && !sawError) {
          const { runPostTaskLearning } = await import("@/lib/learning/protocol");
          void runPostTaskLearning({
            threadId: config.threadId,
            userText,
            taskSuccess: !sawError,
            toolCalls: toolCallCount,
            filesChanged: 0,
            backgroundSupported: true,
          }).catch(() => {});
        }
      } catch {}
    }
  }
  return { verification: completionVerification, sawError };
}

// ---------- Public control plane for Pi ----------

export function cancelPiRun(threadId: string): boolean {
  const run = activeRuns.get(threadId);
  if (!run) return false;
  console.log(`[pi-harness] Cancel requested [${threadId}]`);
  run.abortController.abort(new Error("Cancelled by caller"));
  if (run.timeoutId) clearTimeout(run.timeoutId);
  return true;
}

export function isPiRunActive(threadId: string): boolean {
  return activeRuns.has(threadId);
}

export function getActivePiRuns(): Array<{ threadId: string; modelName: string; startedAt: number }> {
  return Array.from(activeRuns.values()).map((r) => ({
    threadId: r.threadId,
    modelName: r.modelName,
    startedAt: r.startedAt,
  }));
}

export async function shutdownPiHarness(): Promise<void> {
  console.log(`[pi-harness] Shutdown requested, aborting ${activeRuns.size} runs`);
  for (const [tid, run] of activeRuns.entries()) {
    try {
      run.abortController.abort(new Error("Pi harness shutdown"));
      if (run.timeoutId) clearTimeout(run.timeoutId);
    } catch {}
  }
  activeRuns.clear();
}

// Legacy compatibility — route previously imported runCodexHarness
export const runCodexHarness = runPiHarness;
