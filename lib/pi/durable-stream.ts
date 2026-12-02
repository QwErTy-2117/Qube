import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { AssistantEntry } from "@earendil-works/pi-durable";
import { getOrCreateConversation, syncConversationAgent } from "@/lib/pi/durable-conversations";
import { claimDurableDelivery, formatDeliveryPrompt, replyTextFromEntry } from "@/lib/pi/durable-delivery";

export function buildRequestId(threadId: string, turnId: string): string {
  return `${threadId}:${turnId}`;
}

export async function submitDurableChat(threadId: string, text: string, requestId: string, context = BACKGROUND_CONTEXT) {
  const conv = await getOrCreateConversation(threadId, context);
  const submission = await conv.submit({ type: "input", content: text, requestId } as never, context);
  const settled = await submission.wait(context);
  if (settled.status === "done" && settled.type === "input") {
    const entry = await conv.commit((tx) => tx.entry(AssistantEntry, settled.answer!), context);
    return entry?.model?.[0] ?? null;
  }
  return null;
}

export type DurableStreamCursor = {
  emittedText: Map<string, number>;
  emittedReasoning: Map<string, number>;
  emittedToolCalls: Set<string>;
  emittedResults: Set<string>;
  openText: Set<string>;
  openReasoning: Set<string>;
};

export function createDurableStreamCursor(): DurableStreamCursor {
  return {
    emittedText: new Map(),
    emittedReasoning: new Map(),
    emittedToolCalls: new Set(),
    emittedResults: new Set(),
    openText: new Set(),
    openReasoning: new Set(),
  };
}

function assistantTextOf(model: Array<Record<string, unknown>> | undefined): string {
  if (!Array.isArray(model)) return "";
  const out: string[] = [];
  for (const msg of model) {
    const content = (msg as { content?: unknown })?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content as Array<Record<string, unknown>>) {
      if (part?.type === "text" && typeof part.text === "string") out.push(part.text);
    }
  }
  return out.join("");
}

function assistantReasoningOf(model: Array<Record<string, unknown>> | undefined): string {
  if (!Array.isArray(model)) return "";
  const out: string[] = [];
  for (const msg of model) {
    const content = (msg as { content?: unknown })?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content as Array<Record<string, unknown>>) {
      // pi-ai uses { type: "thinking", thinking }; accept the AI SDK-style
      // reasoning part too so mixed/legacy transcripts keep rendering.
      if (part?.type === "thinking" && typeof part.thinking === "string") out.push(part.thinking);
      else if (part?.type === "reasoning" && typeof part.text === "string") out.push(part.text);
    }
  }
  return out.join("");
}

function toolCallsOf(model: Array<Record<string, unknown>> | undefined): Array<{ id: string; name: string; args: unknown }> {
  const calls: Array<{ id: string; name: string; args: unknown }> = [];
  if (!Array.isArray(model)) return calls;
  for (const msg of model) {
    const content = (msg as { content?: unknown })?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content as Array<Record<string, unknown>>) {
      if (part?.type === "toolCall" && typeof part.id === "string" && typeof part.name === "string") {
        calls.push({ id: part.id, name: part.name, args: (part.arguments ?? {}) as unknown });
      }
    }
  }
  return calls;
}

/**
 * Pure diff renderer: translate a ConversationView snapshot into
 * UIMessageStream chunks. Only new/changed content since the cursor
 * produces chunks, so snapshots replay safely.
 */
export function renderDurableViewDiff(
  view: { entries: Array<{ id: string; kind: string; model?: Array<Record<string, unknown>> }> },
  cursor: DurableStreamCursor,
): Array<Record<string, unknown>> {
  const chunks: Array<Record<string, unknown>> = [];
  for (const entry of view.entries) {
    if (entry.kind === "pi.assistant") {
      const reasoning = assistantReasoningOf(entry.model);
      const emittedReasoning = cursor.emittedReasoning.get(entry.id) ?? 0;
      if (reasoning.length > emittedReasoning) {
        const reasoningId = `${entry.id}-reasoning`;
        if (!cursor.openReasoning.has(entry.id)) {
          chunks.push({ type: "reasoning-start", id: reasoningId });
          cursor.openReasoning.add(entry.id);
        }
        chunks.push({
          type: "reasoning-delta",
          id: reasoningId,
          delta: reasoning.slice(emittedReasoning),
        });
        cursor.emittedReasoning.set(entry.id, reasoning.length);
      }
      const text = assistantTextOf(entry.model);
      const emitted = cursor.emittedText.get(entry.id) ?? 0;
      if (text.length > emitted) {
        if (cursor.openReasoning.has(entry.id)) {
          chunks.push({ type: "reasoning-end", id: `${entry.id}-reasoning` });
          cursor.openReasoning.delete(entry.id);
        }
        if (emitted === 0) {
          chunks.push({ type: "text-start", id: entry.id });
          cursor.openText.add(entry.id);
        }
        chunks.push({ type: "text-delta", id: entry.id, delta: text.slice(emitted) });
        cursor.emittedText.set(entry.id, text.length);
      }
      const calls = toolCallsOf(entry.model);
      if (calls.length > 0 && cursor.openReasoning.has(entry.id)) {
        chunks.push({ type: "reasoning-end", id: `${entry.id}-reasoning` });
        cursor.openReasoning.delete(entry.id);
      }
      for (const call of calls) {
        if (cursor.emittedToolCalls.has(call.id)) continue;
        cursor.emittedToolCalls.add(call.id);
        chunks.push({ type: "tool-input-available", toolCallId: call.id, toolName: call.name, input: call.args });
      }
    } else if (entry.kind === "pi.tool-result") {
      if (cursor.emittedResults.has(entry.id)) continue;
      cursor.emittedResults.add(entry.id);
      const msgs = Array.isArray(entry.model) ? entry.model : [];
      for (const msg of msgs as Array<Record<string, unknown>>) {
        if (msg?.role !== "toolResult" || typeof msg.toolCallId !== "string") continue;
        const parts = Array.isArray(msg.content) ? (msg.content as Array<Record<string, unknown>>) : [];
        const text = parts.filter((p) => p?.type === "text").map((p) => String(p.text ?? "")).join("");
        if (msg.isError === true) {
          chunks.push({ type: "tool-output-error", toolCallId: msg.toolCallId, errorText: text.slice(0, 2000) || "Tool failed" });
        } else {
          chunks.push({ type: "tool-output-available", toolCallId: msg.toolCallId, output: text });
        }
      }
    }
  }
  return chunks;
}

export function closeDurableStreamCursor(cursor: DurableStreamCursor): Array<Record<string, unknown>> {
  const chunks: Array<Record<string, unknown>> = [];
  for (const id of cursor.openReasoning) chunks.push({ type: "reasoning-end", id: `${id}-reasoning` });
  for (const id of cursor.openText) chunks.push({ type: "text-end", id });
  cursor.openReasoning.clear();
  cursor.openText.clear();
  return chunks;
}

/** Mark a view as fully seen without emitting (baseline before a new turn). */
export function baselineDurableCursor(
  view: { entries: Array<{ id: string; kind: string; model?: Array<Record<string, unknown>> }> },
  cursor: DurableStreamCursor,
): void {
  for (const entry of view.entries) {
    if (entry.kind === "pi.assistant") {
      cursor.emittedText.set(entry.id, assistantTextOf(entry.model).length);
      cursor.emittedReasoning.set(entry.id, assistantReasoningOf(entry.model).length);
      for (const call of toolCallsOf(entry.model)) cursor.emittedToolCalls.add(call.id);
    } else if (entry.kind === "pi.tool-result") {
      cursor.emittedResults.add(entry.id);
    }
  }
}

/**
 * Stream one durable turn into a UIMessageStream writer: subscribe to the
 * conversation view, submit the input, forward diffs until settlement.
 */
export async function streamDurableToWriter(
  threadId: string,
  text: string,
  requestId: string,
  writer: { write: (chunk: unknown) => void },
  opts?: {
    context?: typeof BACKGROUND_CONTEXT;
    signal?: AbortSignal;
    modelName?: string;
    reasoningEffort?: string;
    instanceId?: string;
    /** Injectable capability loaders; defaults to MCP + connectors. */
    capabilities?: import("@/lib/pi/durable-capabilities").TurnCapabilities;
    /** Disable per-turn capability loading entirely (tests/headless). */
    skipCapabilities?: boolean;
    /**
     * Foreground (user-chat) turn: kernel-gated tools may ask approval via
     * the existing permission card instead of denying. Omit (or false) for
     * background turns, which stay headless-safe. Callers: app/api/chat
     * passes true; anything headless leaves it unset.
     */
    interactive?: boolean;
    /** main for the user's conversation, secondary for background work. */
    role?: import("@/lib/pi/session-role").SessionRole;
  },
): Promise<void> {
  const context = opts?.context ?? BACKGROUND_CONTEXT;
  const { formatProviderError } = await import("@/lib/pi/harness");
  const conv = await syncConversationAgent(
    threadId,
    { modelName: opts?.modelName ?? null, reasoningEffort: opts?.reasoningEffort, role: opts?.role },
    context,
  );
  // Record this turn's foreground-ness for the durable browser extension
  // (process-global registry): tool executes resolve their chat thread via
  // the ThreadMap and read interactivity from here. Best-effort, never fatal.
  try {
    const { setBrowserTurnContext } = await import("@/lib/pi/durable-browser");
    setBrowserTurnContext(threadId, { interactive: opts?.interactive ?? false });
  } catch {}
  // Load this turn's MCP + connector tools into the process registry
  // before generation resolves the tool set. Non-fatal and cleaned up
  // after the turn so stdio MCP clients never leak.
  let capabilityCleanup: (() => Promise<void>) | undefined;
  if (!opts?.skipCapabilities) {
    try {
      const { getDurableRegistry } = await import("@/lib/pi/durable");
      const { installTurnCapabilities, defaultCapabilityLoaders } = await import("@/lib/pi/durable-capabilities");
      const registry = await getDurableRegistry();
      const loaders = opts?.capabilities ?? defaultCapabilityLoaders(threadId, opts?.instanceId, { interactive: opts?.interactive ?? false });
      const installed = await installTurnCapabilities(registry as never, loaders);
      capabilityCleanup = installed.cleanup;
      if (installed.errors.length > 0) {
        console.warn(`[durable] Capability load warnings: ${installed.errors.map((e) => `${e.source}:${e.error}`).join(" | ").slice(0, 300)}`);
      }
    } catch (e: unknown) {
      console.warn("[durable] Capability install failed (non-fatal):", e instanceof Error ? e.message : String(e));
    }
  }
  // Delivery ledger: the same claim/verify rule the streaming harness uses, so
  // a finished background job reaches the conversation on either path.
  const delivery = await claimDurableDelivery({ threadId, role: opts?.role });
  // The directive rides on the input, not on the stored instructions: it
  // applies to this turn only, so a later turn can never inherit a stale claim.
  const input = delivery.claimed.length > 0
    ? `${text}\n\n${formatDeliveryPrompt(delivery.claimed)}`
    : text;

  const cursor = createDurableStreamCursor();
  const view = await conv.viewState(context);
  const current = (view as unknown as { value?: unknown }).value ?? view;
  baselineDurableCursor((current as { entries: [] }).entries ? (current as never) : { entries: [] }, cursor);
  let disposed = false;
  let sub: { dispose?: () => void } | undefined;
  try {
    sub = (view as unknown as { subscribe?: (fn: (v: never) => void) => { dispose?: () => void } }).subscribe?.((v) => {
      try {
        for (const chunk of renderDurableViewDiff(v as never, cursor)) writer.write(chunk);
      } catch {}
    }) as never;
  } catch {}
  const submission = await conv.submit({ type: "input", content: input, requestId } as never, context);
  const abort = opts?.signal;
  try {
    if (abort?.aborted) throw new DOMException("Aborted before durable wait", "AbortError");
    const settled = await Promise.race([
      submission.wait(context),
      ...(abort ? [new Promise<never>((_, reject) => abort.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }))] : []),
    ]);
    for (const chunk of renderDurableViewDiff(((view as unknown as { value?: unknown }).value ?? {}) as never, cursor)) {
      try { writer.write(chunk); } catch {}
    }
    // Verify delivery from what the user actually saw, then close the claim.
    try {
      const answer = settled.status === "done" && settled.type === "input" ? settled.answer : undefined;
      const entry = answer ? await conv.commit((tx) => tx.entry(AssistantEntry, answer), context) : undefined;
      await delivery.finalize(replyTextFromEntry(entry ?? undefined));
    } catch {
      await delivery.release();
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/abort/i.test(msg)) throw e;
    await delivery.release();
    const hint = formatProviderError(msg, opts?.modelName, true);
    const id = `pi-durable-error-${Date.now()}`;
    try {
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: hint });
      writer.write({ type: "text-end", id });
    } catch {}
    throw e;
  } finally {
    if (!disposed) {
      disposed = true;
      try { sub?.dispose?.(); } catch {}
      try { (view as unknown as { dispose?: () => void }).dispose?.(); } catch {}
      for (const chunk of closeDurableStreamCursor(cursor)) {
        try { writer.write(chunk); } catch {}
      }
    }
    // Durable-path parity: deterministic single-observer learning (fire-and-forget).
    try {
      const { isMemoryEnabled } = await import("@/lib/memory/tools-core");
      if (isMemoryEnabled() && text && text.trim().length >= 8) {
        const { observeTurn } = await import("@/lib/memory/observe");
        void observeTurn({ threadId, userText: text.slice(0, 2000) }).catch(() => {});
      }
    } catch {}
    if (capabilityCleanup) {
      try { await capabilityCleanup(); } catch {}
    }
  }
}
