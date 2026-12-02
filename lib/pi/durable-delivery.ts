/**
 * Delivery ledger for the durable path.
 *
 * The streaming harness claims pending announcements before a turn and verifies
 * delivery from the visible reply afterwards. The durable path (`PI_DURABLE_ENABLED=1`)
 * skipped both, so a finished background job could sit in the ledger forever
 * without ever reaching the conversation.
 *
 * This module gives the durable path the same two steps, against the same
 * ledger, so switching harnesses cannot change whether the user is told
 * something. It is deliberately independent of any prompt text: the caller
 * decides how the claimed items appear, and the ledger only records the
 * outcome.
 */

import type { Announcement } from "@/lib/scheduler/announcements";

export interface DurableDelivery {
  /** Items this turn is allowed to state; empty when there is nothing to say. */
  claimed: Announcement[];
  /** Write the claimed items back to pending after a failed turn. */
  release: () => Promise<void>;
  /**
   * Record the items as delivered. `reply` is the text the user actually saw;
   * items it does not mention stay pending so they are stated next time.
   */
  finalize: (reply: string) => Promise<void>;
}

const NOTHING: Announcement[] = [];

/**
 * Claim the pending announcements for a durable main conversation.
 *
 * A background conversation never claims: delivery belongs to the one
 * conversation the user reads. Passing `role` here rather than checking at the
 * call site keeps that rule in one place.
 */
export async function claimDurableDelivery(input: {
  threadId: string;
  role?: import("@/lib/pi/session-role").SessionRole;
  limit?: number;
}): Promise<DurableDelivery> {
  const { resolveSessionRole } = await import("@/lib/pi/session-role");
  if (resolveSessionRole(input.role) !== "main" || !input.threadId) {
    return {
      claimed: NOTHING,
      release: async () => {},
      finalize: async () => {},
    };
  }

  let claimed: Announcement[] = NOTHING;
  try {
    const { claimPendingAnnouncements } = await import("@/lib/scheduler/announcements");
    claimed = await claimPendingAnnouncements({ limit: input.limit ?? 3, threadId: input.threadId });
  } catch {
    claimed = NOTHING;
  }

  const ids = claimed.map((item) => String(item.id));
  if (ids.length === 0) {
    return { claimed, release: async () => {}, finalize: async () => {} };
  }

  return {
    claimed,
    release: async () => {
      try {
        const { releaseAnnouncementClaims } = await import("@/lib/scheduler/announcements");
        await releaseAnnouncementClaims(ids, input.threadId);
      } catch {}
    },
    finalize: async (reply: string) => {
      try {
        const { markAnnouncementsDeliveredIfMentioned } = await import("@/lib/scheduler/announcements");
        const text = String(reply || "").trim();
        if (!text) {
          // Nothing was stated: leave the items pending for the next turn.
          const { releaseAnnouncementClaims } = await import("@/lib/scheduler/announcements");
          await releaseAnnouncementClaims(ids, input.threadId);
          return;
        }
        // Only items the reply actually mentions count as delivered; the ledger
        // clears this turn's claim on the rest, so they are stated next time.
        await markAnnouncementsDeliveredIfMentioned(claimed, text, { threadId: input.threadId });
      } catch {}
    },
  };
}

/** Extract the visible reply text from a settled durable answer. */
export function replyTextFromEntry(entry: unknown): string {
  const model = (entry as { model?: unknown } | null | undefined)?.model;
  if (!Array.isArray(model)) return "";
  const out: string[] = [];
  for (const message of model) {
    const content = (message as { content?: unknown })?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content as Array<Record<string, unknown>>) {
      if (part?.type === "text" && typeof part.text === "string") out.push(part.text);
    }
  }
  return out.join("").trim();
}

/**
 * The instruction a durable conversation carries for the turn that has claimed
 * items. It is appended to the conversation's instructions for one turn only:
 * the next turn claims its own items, so a stale directive cannot linger.
 *
 * Wording is the delivery brief's, not a second voice: state the result once,
 * in the same reply, and never describe how the work was done.
 */
export function formatDeliveryPrompt(claimed: Announcement[]): string {
  const lines = claimed.map((item) => {
    const name = String(item.taskName || "Background work").slice(0, 80);
    const excerpt = String(item.excerpt || "").replace(/\s+/g, " ").slice(0, 400);
    return `- ${name}: ${excerpt}`;
  });
  return [
    "## Background results to deliver",
    "Work finished in a background session while the user was away. State each item in this reply, in one voice, in the same flow as the answer — never a detached block, never a second greeting, never a description of how the work was done.",
    "<pending_announcements>",
    ...lines,
    "</pending_announcements>",
  ].join("\n");
}
