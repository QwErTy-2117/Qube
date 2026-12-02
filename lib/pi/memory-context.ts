/**
 * Memory recall context + background observation for the Pi harness.
 * Single memory block via lib/memory/brief; single observer via
 * lib/memory/observe. Never throws (memory is non-fatal).
 *
 * What a turn sees is decided by its session role (see ./session-role): the
 * main conversation gets the user's goals and what they were told; a secondary
 * session gets the background state it has to carry forward. The two sets are
 * disjoint on purpose — mixing them is what put scheduled upkeep and
 * monitoring into ordinary chat turns.
 */

import { isMemoryEnabled } from "@/lib/memory/tools-core";
import {
  allowsBackgroundContext,
  allowsDeliveryContext,
  resolveSessionRole,
  type SessionRole,
} from "./session-role";

export type ContextBlock = {
  /** Heading line, written for the model, not for the user. */
  heading: string;
  body: string;
};

/** Raw briefs, already fetched. Kept flat so block selection stays pure. */
export type MemoryContextBriefs = {
  memory?: string | undefined;
  pastChats?: string | undefined;
  announcements?: string | undefined;
  announcementHistory?: string | undefined;
  heartbeatWork?: string | undefined;
  approvals?: string | undefined;
  heartbeat?: string | undefined;
  scheduled?: string | undefined;
  suggestions?: string | undefined;
  proactivePreferences?: string | undefined;
  rejectedSuggestions?: string | undefined;
  goals?: string | undefined;
};

const HEADINGS = {
  memory: "## Recalled memory (auto — bounded, relevance-ranked)",
  pastChats: "## Past chats (use list_sessions/read_session to recall details when the user refers to them)",
  announcements: "## Background results the user has not seen yet",
  announcementHistory: "## Background results already delivered — answer questions from these, never re-announce",
  heartbeatWork: "## Background work — continue from stored progress",
  approvals: "## Background approvals — prepared work awaiting a decision",
  heartbeat: "## Periodic check — what it found",
  scheduled: "## Scheduled runs — recent results and what is next",
  suggestions: "## Custom suggestions for this user",
  proactivePreferences: "## Active proactive preferences",
  rejectedSuggestions: "## Recently rejected suggestions (do NOT re-suggest these)",
  goals: "## Goals — resume or close",
} as const satisfies Record<keyof MemoryContextBriefs, string>;

/**
 * Pick the briefs a role may see, in a fixed order.
 *
 * Fixed order matters: the block sequence is part of the cached prompt prefix,
 * so reordering it would invalidate the cache on every turn.
 */
export function selectContextBlocks(
  role: SessionRole | undefined,
  briefs: MemoryContextBriefs,
): ContextBlock[] {
  const resolved = resolveSessionRole(role);
  const delivery = allowsDeliveryContext(resolved);
  const background = allowsBackgroundContext(resolved);
  const blocks: ContextBlock[] = [];

  const add = (key: keyof MemoryContextBriefs) => {
    const body = briefs[key];
    if (!body || !body.trim()) return;
    blocks.push({ heading: HEADINGS[key], body: body.trim() });
  };

  add("memory");
  add("pastChats");

  if (delivery) {
    add("announcements");
    add("announcementHistory");
  }

  if (background) {
    add("heartbeatWork");
    add("approvals");
    add("heartbeat");
    add("scheduled");
    add("suggestions");
    add("proactivePreferences");
    add("rejectedSuggestions");
  }

  // Both roles own goals: the conversation resumes them, background work
  // closes them. Neither may invent a new one the user did not ask for.
  add("goals");

  return blocks;
}

function renderBlocks(blocks: ContextBlock[]): string {
  return blocks.map((block) => `${block.heading}\n${block.body}`).join("\n\n");
}

function lastUserText(messages: Array<Record<string, unknown>>): string {
  try {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m: unknown = messages[i];
      if ((m as { role?: string }).role !== "user") continue;
      const parts = (m as { parts?: unknown; content?: unknown }).parts ?? (m as { content?: unknown }).content;
      if (Array.isArray(parts)) {
        const text = (parts as Array<{ text?: unknown }>)
          .map((p) => (typeof p?.text === "string" ? p.text : ""))
          .filter(Boolean)
          .join(" ")
          .trim();
        if (text) return text.slice(0, 500);
      } else if (typeof parts === "string" && parts.trim()) {
        return parts.trim().slice(0, 500);
      }
    }
  } catch {}
  return "";
}

function pastChatsBlock(
  sessions: Array<{ id: string; title?: string }>,
  currentThreadId: string,
): string | undefined {
  const others = sessions.filter((s) => s.id !== currentThreadId).slice(0, 6);
  if (others.length === 0) return undefined;
  return others.map((s) => `- ${s.title || "Untitled"} [${s.id}]`).join("\n");
}

function proactivePreferenceBlocks(state: unknown): Pick<
  MemoryContextBriefs,
  "proactivePreferences" | "rejectedSuggestions"
> {
  const store = state as
    | { preferences?: Array<Record<string, unknown>>; suggestions?: Array<Record<string, unknown>> }
    | null
    | undefined;
  if (!store) return {};

  const active = (store.preferences || []).filter((p) => p.enabled);
  const rejected = (store.suggestions || [])
    .filter((s) => s.outcome === "rejected" || s.outcome === "dismissed")
    .slice(-3);

  return {
    proactivePreferences:
      active.length === 0
        ? undefined
        : active
            .slice(0, 5)
            .map((p) => {
              const topic = String(p.topic || "").slice(0, 100);
              const frequency = p.frequency ? ` (${String(p.frequency)})` : "";
              return `- ${String(p.kind)}: ${topic}${frequency} [scope:${String(p.scope)}]`;
            })
            .join("\n"),
    rejectedSuggestions:
      rejected.length === 0
        ? undefined
        : rejected.map((s) => `- ${String(s.topic || "").slice(0, 100)}`).join("\n"),
  };
}

/** Warm cache + recall the single bounded memory block + the role's briefs. */
export async function buildMemoryContext(
  messages: Array<Record<string, unknown>>,
  currentThreadId: string,
  opts?: { scopeKey?: string; role?: SessionRole },
): Promise<string> {
  try {
    const role = resolveSessionRole(opts?.role);
    const memoryOn = isMemoryEnabled();
    const query = lastUserText(messages);
    const delivery = allowsDeliveryContext(role);
    const background = allowsBackgroundContext(role);

    const [briefMod, sessions, proactive] = await Promise.all([
      memoryOn ? import("@/lib/memory/brief").catch(() => null) : Promise.resolve(null),
      import("@/lib/memory/session-store")
        .then((m) => m.listSessions().catch(() => []))
        .catch(() => [] as Array<{ id: string; title?: string }>),
      background
        ? import("@/lib/proactivity/store")
            .then((m) => m.loadProactiveState().catch(() => null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    let memory = "";
    if (briefMod && memoryOn) {
      try {
        memory = await briefMod.buildMemoryBrief({ query, scopeKey: opts?.scopeKey });
      } catch {}
      try {
        const { logMemoryRetrieved } = await import("@/lib/agent/observability");
        if (query && memory) {
          await logMemoryRetrieved(currentThreadId, query.slice(0, 200), [], ["auto-inject brief"]).catch(() => {});
        }
      } catch {}
    }

    const briefs: MemoryContextBriefs = {
      memory: memory ? memory.trim().slice(0, 3600) : undefined,
      pastChats: pastChatsBlock(sessions as Array<{ id: string; title?: string }>, currentThreadId),
      ...(background ? proactivePreferenceBlocks(proactive) : {}),
    };

    if (delivery) {
      // Only the delivery half of the ledger: what finished in the background
      // and still has to reach the user. Reading the other half (work ledger,
      // heartbeat state, schedules) is a secondary session's job.
      try {
        const { buildDeliveryBrief } = await import("@/lib/proactivity/heartbeat-brief");
        const delivered = await buildDeliveryBrief({ query, threadId: currentThreadId }).catch(() => null);
        briefs.announcements = delivered?.announcementsBlock;
        briefs.announcementHistory = delivered?.announcementHistoryBlock;
      } catch {}
    }

    if (background) {
      try {
        const { buildBackgroundBrief } = await import("@/lib/proactivity/heartbeat-brief");
        const state = await buildBackgroundBrief().catch(() => null);
        briefs.heartbeatWork = state?.workBlock;
        briefs.approvals = state?.approvalBlock;
        briefs.heartbeat = state?.heartbeatBlock;
        briefs.scheduled = state?.scheduledBlock;
        briefs.suggestions = state?.suggestionsBlock;
      } catch {}
    }

    try {
      const { buildGoalsBrief } = await import("@/lib/goals/store");
      briefs.goals = await buildGoalsBrief(5).catch(() => undefined);
    } catch {}

    return renderBlocks(selectContextBlocks(role, briefs));
  } catch {
    return "";
  }
}

/**
 * Fire-and-forget observation: single deterministic observer for the latest
 * user message(s). Idempotent per thread+text (see lib/memory/observe).
 */
export function extractAndSaveMemories(messages: Array<Record<string, unknown>>, threadId?: string): void {
  try {
    const texts: string[] = [];
    for (let i = messages.length - 1; i >= 0 && texts.length < 3; i--) {
      const m = messages[i] as { role?: string; parts?: unknown; content?: unknown };
      if (m?.role !== "user") continue;
      const parts = m.parts ?? m.content;
      let text = "";
      if (Array.isArray(parts)) {
        text = (parts as Array<{ text?: unknown }>)
          .map((p) => (typeof p?.text === "string" ? (p.text as string) : ""))
          .filter(Boolean)
          .join(" ")
          .trim();
      } else if (typeof parts === "string") {
        text = parts.trim();
      }
      if (text) texts.unshift(text);
    }
    const latest = texts[texts.length - 1] || "";
    if (latest.length < 8) return;
    if (!isMemoryEnabled()) return;
    const tid = threadId || "legacy-harness";
    void (async () => {
      try {
        const { observeTurn } = await import("@/lib/memory/observe");
        await observeTurn({ threadId: tid, userText: latest }).catch(() => {});
      } catch {}
    })();
  } catch {}
}
