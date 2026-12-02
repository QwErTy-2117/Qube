/**
 * The manage_goals tool is the explicit path for §3.3: the user describes a
 * goal, it gets added; the agent adds the tasks under it. These tests drive the
 * tool through its real JSON contract.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createPiAgentTools } from "@/lib/pi/agent-tools";

const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

type Reply = Record<string, any>;

async function call(args: Record<string, unknown>): Promise<Reply> {
  const tools = createPiAgentTools({ threadId: `tool_${uid()}` });
  const manageGoals = tools.manage_goals as { execute: (input: never) => Promise<string> };
  return JSON.parse(await manageGoals.execute(args as never)) as Reply;
}

describe("manage_goals", () => {
  it("adds a described goal once and merges a repeat", async () => {
    const title = `Plan the ${uid()} offsite`;
    const first = await call({ action: "add", title, doneCriteria: "Date and venue booked" });
    assert.equal(first.created, true);
    assert.ok(first.goal?.id);

    const repeat = await call({ action: "add", title: `  ${title.toUpperCase()} ` });
    assert.equal(repeat.created, false, "the same goal is not added twice");
    assert.equal(repeat.goal?.id, first.goal.id);
    assert.match(repeat.note, /already existed/);
  });

  it("lists a goal with the tasks under it", async () => {
    const title = `Goal with tasks ${uid()}`;
    const added = await call({ action: "add", title });
    const task = await call({ action: "add_task", goalId: added.goal.id, title: "Compare three options" });
    assert.equal(task.created, true);

    const listed = await call({ action: "list" });
    const found = (listed.goals as Array<Record<string, any>>).find((g) => g.id === added.goal.id);
    assert.ok(found, "the goal is listed");
    assert.equal(found!.tasks.length, 1);
    assert.equal(found!.tasks[0].title, "Compare three options");
    assert.equal(found!.tasks[0].status, "open");
  });

  it("does not repeat a task inside one goal", async () => {
    const added = await call({ action: "add", title: `Task dedupe ${uid()}` });
    const first = await call({ action: "add_task", goalId: added.goal.id, title: "Book the venue" });
    const repeat = await call({ action: "add_task", goalId: added.goal.id, title: "book the venue" });
    assert.equal(first.created, true);
    assert.equal(repeat.created, false);
    assert.equal(repeat.task?.id, first.task?.id);
  });

  it("moves a task and closes the goal", async () => {
    const added = await call({ action: "add", title: `Status flow ${uid()}` });
    const task = await call({ action: "add_task", goalId: added.goal.id, title: "Send the invite" });

    const moved = await call({ action: "set_task_status", taskId: task.task.id, status: "in_progress" });
    assert.equal(moved.ok, true);

    const listed = await call({ action: "list" });
    const found = (listed.goals as Array<Record<string, any>>).find((g) => g.id === added.goal.id);
    assert.equal(found!.tasks[0].status, "in_progress");

    const done = await call({ action: "complete", goalId: added.goal.id });
    assert.equal(done.ok, true);

    const after = await call({ action: "list" });
    assert.ok(!(after.goals as Array<Record<string, any>>).some((g) => g.id === added.goal.id), "closed goals leave the list");
  });

  it("reports a missing goal or task instead of throwing", async () => {
    const missingGoal = await call({ action: "add_task", goalId: "goal_nope", title: "x" });
    assert.match(missingGoal.error, /not found|limit/i);

    const missingTask = await call({ action: "set_task_status", taskId: "task_nope", status: "done" });
    assert.match(missingTask.error, /not found/i);

    const noTitle = await call({ action: "add" });
    assert.match(noTitle.error, /title is required/);
  });

  it("marks background work as the agent's own", async () => {
    const tools = createPiAgentTools({ threadId: `bg_${uid()}`, background: true });
    const manageGoals = tools.manage_goals as { execute: (input: never) => Promise<string> };
    const added = JSON.parse(
      await manageGoals.execute({ action: "add", title: `Background goal ${uid()}` } as never),
    ) as Reply;
    const task = JSON.parse(
      await manageGoals.execute({ action: "add_task", goalId: added.goal.id, title: "One step" } as never),
    ) as Reply;

    const { getGoal } = await import("@/lib/goals/store");
    const stored = await getGoal(added.goal.id);
    assert.equal(stored?.source, "agent", "a background session records the agent as the source");
    assert.equal(stored?.tasks[0]?.source, "secondary", "and its steps as secondary work");
  });
});
