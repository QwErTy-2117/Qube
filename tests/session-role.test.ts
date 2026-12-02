/**
 * Session-role regression guards.
 *
 * The bug these lock down: every turn of the user's conversation was handed
 * the heartbeat recap, the schedule recap, the work ledger, pending approvals
 * and the suggestion queue. A short question then waited on unrelated upkeep.
 * A turn's role now decides which briefs it can see, and the two halves are
 * disjoint.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  allowsBackgroundContext,
  allowsDeliveryContext,
  isMainSession,
  resolveSessionRole,
  type SessionRole,
} from "@/lib/pi/session-role";
import { selectContextBlocks, type MemoryContextBriefs } from "@/lib/pi/memory-context";

const ALL_BRIEFS: MemoryContextBriefs = {
  memory: "Core: the user is Luca.",
  pastChats: "- Tile project [thread_tiles]",
  announcements: "<pending_announcements>\n- daily report finished\n</pending_announcements>",
  announcementHistory: "<announcement_history>\n- orbital launch confirmed\n</announcement_history>",
  heartbeatWork: "<heartbeat_work>\n- inbox triage\n</heartbeat_work>",
  approvals: "<heartbeat_approvals>\n- send the draft\n</heartbeat_approvals>",
  heartbeat: "<heartbeat_recap>\n- 2 pending\n</heartbeat_recap>",
  scheduled: "<scheduled_recap>\n- daily 08:00\n</scheduled_recap>",
  suggestions: "<proactive_suggestions>\n- automate the weekly report\n</proactive_suggestions>",
  proactivePreferences: "- timing: weekly report (weekly)",
  rejectedSuggestions: "- stock alerts",
  goals: "- Finish the tile quote [in_progress]",
};

const BACKGROUND_KEYS = [
  "heartbeatWork",
  "approvals",
  "heartbeat",
  "scheduled",
  "suggestions",
  "proactivePreferences",
  "rejectedSuggestions",
] as const;

const DELIVERY_KEYS = ["announcements", "announcementHistory"] as const;

function bodies(role: SessionRole | undefined, briefs: MemoryContextBriefs): string {
  return selectContextBlocks(role, briefs)
    .map((block) => block.body)
    .join("\n\n");
}

describe("session roles", () => {
  it("treats an unlabelled turn as the conversation", () => {
    assert.equal(resolveSessionRole(undefined), "main");
    assert.equal(resolveSessionRole(null), "main");
    assert.equal(resolveSessionRole("nonsense"), "main");
    assert.equal(resolveSessionRole("main"), "main");
    assert.equal(resolveSessionRole("secondary"), "secondary");
  });

  it("splits delivery from background work", () => {
    assert.equal(isMainSession("main"), true);
    assert.equal(isMainSession("secondary"), false);
    assert.equal(allowsDeliveryContext("main"), true);
    assert.equal(allowsBackgroundContext("main"), false);
    assert.equal(allowsDeliveryContext("secondary"), false);
    assert.equal(allowsBackgroundContext("secondary"), true);
  });
});

describe("what the conversation is allowed to see", () => {
  const blocks = selectContextBlocks("main", ALL_BRIEFS);
  const text = bodies("main", ALL_BRIEFS);

  it("gets recall, delivered results, and the user's goals", () => {
    assert.ok(text.includes("Core: the user is Luca."));
    assert.ok(text.includes("Tile project"));
    for (const key of DELIVERY_KEYS) assert.ok(text.includes(ALL_BRIEFS[key]!), `missing ${key}`);
    assert.ok(text.includes("Finish the tile quote"));
  });

  it("never gets heartbeat, schedule, work, approval or suggestion state", () => {
    for (const key of BACKGROUND_KEYS) {
      assert.ok(!text.includes(ALL_BRIEFS[key]!), `conversation leaked ${key}`);
    }
    for (const marker of ["<heartbeat_recap>", "<scheduled_recap>", "<heartbeat_work>", "<heartbeat_approvals>", "<proactive_suggestions>"]) {
      assert.ok(!text.includes(marker), `conversation leaked ${marker}`);
    }
  });

  it("renders an empty context when nothing is known", () => {
    assert.deepEqual(selectContextBlocks("main", {}), []);
    assert.equal(bodies("main", {}), "");
  });

  it("skips blank briefs instead of emitting empty headings", () => {
    const sparse = selectContextBlocks("main", { memory: "   ", goals: "  \n ", pastChats: "kept" });
    assert.equal(sparse.length, 1);
    assert.equal(sparse[0]?.body, "kept");
  });

  it("is order-stable so the cached prompt prefix does not churn", () => {
    const first = selectContextBlocks("main", ALL_BRIEFS).map((block) => block.heading);
    const second = selectContextBlocks("main", ALL_BRIEFS).map((block) => block.heading);
    assert.deepEqual(first, second);
    assert.equal(blocks.length, first.length);
  });
});

describe("what a background session is allowed to see", () => {
  const text = bodies("secondary", ALL_BRIEFS);

  it("gets the work it has to continue", () => {
    for (const key of BACKGROUND_KEYS) assert.ok(text.includes(ALL_BRIEFS[key]!), `missing ${key}`);
    assert.ok(text.includes("Finish the tile quote"));
  });

  it("does not get the conversation's delivery duties", () => {
    for (const key of DELIVERY_KEYS) {
      assert.ok(!text.includes(ALL_BRIEFS[key]!), `background session leaked ${key}`);
    }
    assert.ok(!text.includes("<pending_announcements>"));
    assert.ok(!text.includes("<announcement_history>"));
  });
});
