/**
 * The regression this guards, end to end: a plain conversation turn must not
 * receive heartbeat, schedule, work-ledger, approval or suggestion state.
 *
 * The unit tests in session-role.test.ts prove the selection policy. This one
 * drives the real stores and asserts on the context string the harness would
 * inject, so a future block cannot sneak back through buildMemoryContext.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildMemoryContext } from "@/lib/pi/memory-context";
import { recordAnnouncement } from "@/lib/scheduler/announcements";
import { addPendingAction } from "@/lib/scheduler/heartbeat-state";
import { createTask } from "@/lib/scheduler/task-store";

const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const BACKGROUND_MARKERS = [
  "<heartbeat_recap>",
  "<scheduled_recap>",
  "<heartbeat_work>",
  "<heartbeat_approvals>",
  "<proactive_suggestions>",
];

describe("session context isolation", () => {
  const id = uid();
  const threadId = `thread_ctx_${id}`;
  const heartbeatNote = `heartbeat-note-${id}`;
  const scheduledName = `scheduled-task-${id}`;
  const announcementText = `The Saturday party list is ready (${id}).`;

  let ready: Promise<void> | null = null;
  const seed = () =>
    (ready ??= (async () => {
      await addPendingAction(heartbeatNote);
      await createTask({
        name: scheduledName,
        instructions: `Keep an eye on the ${id} budget.`,
        scheduleKind: "interval",
        intervalMinutes: 60,
      });
      const recorded = await recordAnnouncement({
        taskId: `task_${id}`,
        taskName: "Party list",
        output: announcementText,
      });
      assert.ok(recorded, "the announcement ledger accepted the result");
    })());

  it("gives the conversation the delivered result and nothing else", async () => {
    await seed();
    const context = await buildMemoryContext([{ role: "user", parts: [{ type: "text", text: "hi" }] }], threadId, {
      role: "main",
    });

    assert.ok(context.includes(announcementText), "the delivered background result reaches the conversation");
    assert.ok(context.includes("<pending_announcements>"), "it arrives as a delivery block");

    assert.ok(!context.includes(heartbeatNote), "the pending checklist stays out of the conversation");
    assert.ok(!context.includes(scheduledName), "the schedule recap stays out of the conversation");
    for (const marker of BACKGROUND_MARKERS) {
      assert.ok(!context.includes(marker), `the conversation must not receive ${marker}`);
    }
  });

  it("gives a background session the work it has to continue", async () => {
    await seed();
    const context = await buildMemoryContext([{ role: "user", parts: [{ type: "text", text: "continue" }] }], `task_${id}`, {
      role: "secondary",
    });

    assert.ok(context.includes(heartbeatNote), "the pending checklist is visible where the work happens");
    assert.ok(context.includes(scheduledName), "the schedule recap is visible to background work");
    assert.ok(context.includes("<heartbeat_recap>"));
    assert.ok(context.includes("<scheduled_recap>"));

    assert.ok(!context.includes("<pending_announcements>"), "a background session does not deliver to the user");
    assert.ok(!context.includes(announcementText), "and does not restate a result the conversation owns");
  });

  it("defaults an unlabelled turn to the conversation", async () => {
    await seed();
    const context = await buildMemoryContext([], threadId);
    assert.ok(!context.includes(heartbeatNote));
    for (const marker of BACKGROUND_MARKERS) assert.ok(!context.includes(marker));
  });
});
