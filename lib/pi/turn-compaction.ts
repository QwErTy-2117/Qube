/**
 * Context compaction for a run.
 *
 * Two moments need it: before the first model call, when the conversation may
 * already be too large, and after a provider rejects a request as too long.
 * Both do the same four things — compact, fold the summary into the prompt,
 * re-inject authoritative machine state, tell the transcript — so they live
 * here instead of being written out twice in the streaming loop.
 *
 * The caller owns `systemPrompt` and the message list, so this module returns
 * the new values rather than mutating anything by reference. That keeps the
 * harness's loop readable: one assignment per step.
 */

import { estimateToolDefinitionsTokens, resolveContextWindow } from "./context-budget";
import { logContextBudget, startSpan } from "@/lib/agent/observability";

export interface CompactionNotify {
  freshSummary: boolean;
  hardCut?: boolean;
  retried?: boolean;
  stats: any;
}

export interface CompactionRun {
  /** Messages the model should see, after any cut. */
  messages: Array<Record<string, unknown>>;
  /** System prompt with the summary and manifest folded in. */
  systemPrompt: string;
  estimatedPromptTokens: number;
  toolTokensEstimate: number;
  contextWindowTokens: number;
  compacted: boolean;
  freshSummary: boolean;
  /** True when the caller should emit the transcript marker. */
  notify: CompactionNotify | null;
}

/** The `data-compaction` part the chat renders as a timeline entry. */
export function compactionChunk(info: CompactionNotify): Record<string, unknown> {
  return {
    type: "data-compaction",
    data: {
      compacted: true,
      freshSummary: info.freshSummary,
      hardCut: !!info.hardCut,
      retried: !!info.retried,
      keptMessages: info.stats?.keptMessages,
      droppedMessages: info.stats?.droppedMessages,
    },
  };
}

async function withManifest(
  threadId: string,
  systemPrompt: string,
  compacted: boolean,
): Promise<string> {
  if (!compacted) return systemPrompt;
  try {
    // A summary is lossy; the manifest restates the machine-checkable state
    // (files, goals, ledger) that the summary may have dropped.
    const { buildContextManifest } = await import("./context-manifest");
    const manifest = await buildContextManifest({ threadId });
    return manifest ? `${systemPrompt}\n\n${manifest}` : systemPrompt;
  } catch {
    return systemPrompt;
  }
}

/**
 * Preflight: compact only if the request is already near the window. Never
 * throws — a compaction failure must not stop the run, it just means the model
 * sees the full history and the provider may reject it.
 */
export async function preflightCompaction(input: {
  messages: Array<Record<string, unknown>>;
  threadId: string;
  systemPrompt: string;
  modelName?: string;
  request?: Request;
  tools: Record<string, unknown>;
}): Promise<CompactionRun> {
  const contextWindowTokens = resolveContextWindow(input.modelName).tokens;
  const fallbackTools = estimateToolDefinitionsTokens(input.tools).tokens;

  try {
    const { maybeCompactMessages } = await import("./compaction");
    const span = startSpan(input.threadId, "context.compaction", { phase: "preflight" });
    const pre = await maybeCompactMessages({
      messages: input.messages,
      threadId: input.threadId,
      systemPrompt: input.systemPrompt,
      modelName: input.modelName,
      request: input.request,
      tools: input.tools,
    });

    const systemPrompt = await withManifest(
      input.threadId,
      pre.summaryBlock ? `${input.systemPrompt}\n\n${pre.summaryBlock}` : input.systemPrompt,
      pre.compacted,
    );

    void logContextBudget(input.threadId, {
      estimatedTokens: pre.stats.estimatedTotalTokens,
      contextWindow: pre.stats.contextWindow || 0,
      thresholdTokens: pre.stats.thresholdTokens,
      systemTokens: pre.stats.systemTokens,
      toolTokens: pre.stats.toolTokens,
      calibrationFactor: pre.stats.calibrationFactor,
      compacted: pre.compacted,
      freshSummary: pre.freshSummary,
      hardCut: pre.hardCut,
    });

    await span.end("ok", {
      estimatedTokens: pre.stats.estimatedTotalTokens,
      thresholds: pre.stats.thresholdTokens,
      kept: pre.stats.keptMessages,
      dropped: pre.stats.droppedMessages,
      fresh: pre.freshSummary,
      validated: pre.stats.summaryValidated,
    });

    return {
      messages: pre.messages,
      systemPrompt,
      estimatedPromptTokens: pre.stats.estimatedTotalTokens,
      toolTokensEstimate: pre.stats.toolTokens ?? fallbackTools,
      contextWindowTokens,
      compacted: pre.compacted,
      freshSummary: pre.freshSummary,
      notify: pre.freshSummary ? pre : null,
    };
  } catch (e: any) {
    console.warn("[pi-harness] Compaction preflight failed (non-fatal):", (e?.message || String(e)).slice(0, 200));
    return {
      messages: input.messages,
      systemPrompt: input.systemPrompt,
      estimatedPromptTokens: 0,
      toolTokensEstimate: fallbackTools,
      contextWindowTokens,
      compacted: false,
      freshSummary: false,
      notify: null,
    };
  }
}

/**
 * Recovery: the provider rejected the request as too long. Compact hard, and
 * report whether anything was actually removed — a "compacted" result that
 * dropped nothing cannot help, and the caller should stop retrying.
 */
export async function overflowCompaction(input: {
  messages: Array<Record<string, unknown>>;
  threadId: string;
  systemPrompt: string;
  modelName?: string;
  request?: Request;
  tools: Record<string, unknown>;
  toolTokensEstimate: number;
}): Promise<CompactionRun | null> {
  try {
    const { maybeCompactMessages } = await import("./compaction");
    const rec = await maybeCompactMessages({
      messages: input.messages,
      threadId: input.threadId,
      systemPrompt: input.systemPrompt,
      modelName: input.modelName,
      request: input.request,
      tools: input.tools,
      force: true,
      aggressive: true,
    });
    if (!rec.compacted || rec.messages.length >= input.messages.length) return null;

    const systemPrompt = await withManifest(
      input.threadId,
      rec.summaryBlock ? `${input.systemPrompt}\n\n${rec.summaryBlock}` : input.systemPrompt,
      true,
    );

    return {
      messages: rec.messages,
      systemPrompt,
      estimatedPromptTokens: rec.stats.estimatedTotalTokens,
      toolTokensEstimate: rec.stats.toolTokens ?? input.toolTokensEstimate,
      contextWindowTokens: resolveContextWindow(input.modelName).tokens,
      compacted: true,
      freshSummary: rec.freshSummary,
      notify: { ...rec, retried: true },
    };
  } catch (e: any) {
    console.warn("[pi-harness] Overflow recovery failed:", (e?.message || String(e)).slice(0, 200));
    return null;
  }
}
