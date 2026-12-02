/**
 * Goal runner — how goals actually get done.
 *
 * Flow (all work happens in secondary sessions; the main conversation is
 * never involved in execution):
 *
 *   goal created (chat tool or Goals page)
 *     → ensureGoalPlan:      a one-shot planner session breaks the goal into
 *                            3-8 concrete tasks and stores them on the goal
 *     → executeGoal:         tasks run sequentially, each in its own
 *                            secondary session; progress + events update the
 *                            goal record as work completes
 *     → goal completed /     final event; the main session mentions it to
 *       awaiting_input       the user in its own words next turn
 *
 * Duplication guards:
 * - goals: createGoal() dedupes active goals by normalized title/hash
 * - tasks: setGoalTasks()/addGoalTask() normalize titles and skip exact
 *   duplicates; the planner prompt is told to merge similar steps
 */

import { appendEvent } from "./session-events";
import { runSecondarySession, type SecondaryRunOptions } from "./secondary-sessions";
import {
  createGoal,
  getGoal,
  setGoalTasks,
  updateGoalTask,
  updateGoalStatus,
  goalProgress,
  type Goal,
} from "@/lib/goals/goals";

const PLANNER_INSTRUCTIONS = (title: string, doneCriteria?: string) => `You are the planner for one goal inside Qube, a personal assistant.

GOAL: ${title}
${doneCriteria ? `DONE MEANS: ${doneCriteria}` : ""}

Break this goal into the minimum set of concrete, individually executable tasks (2-8). Tasks must be actions a headless agent session can actually perform with tools (research, write files, fetch pages, prepare drafts, check calendars, etc.) — never user actions. Merge similar steps; do not invent filler tasks. If the goal is already fully described by one action, one task is fine.

Reply with ONLY a JSON array of task strings, e.g. ["Research X", "Draft Y in documents/", "Verify Z"]. No prose, no markdown fence.`;

const TASK_INSTRUCTIONS = (goal: Goal, taskTitle: string, prevNotes: string[]) => `You are a secondary session working on ONE task of a goal inside Qube, a personal assistant. You are invisible to the user: never ask questions, never wait for input — act with tools and finish.

GOAL: ${goal.title}
${goal.doneCriteria ? `DONE MEANS: ${goal.doneCriteria}` : ""}
TASK: ${taskTitle}
${prevNotes.length > 0 ? `Notes from earlier tasks of this goal (context, do not redo):\n${prevNotes.slice(-6).map((n) => `- ${n}`).join("\n")}` : ""}

Do the task fully with tools (research, write files under the workspace documents/, prepare drafts, etc.). External side effects (send/post/publish/delete) are NOT allowed headless: prepare the draft/action locally and describe it in your summary instead. Finish with a short summary (≤6 sentences) of what was done and where the output lives.`;

function parseTaskList(raw: string): string[] {
  try {
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const start = cleaned.indexOf("[");
    const end = cleaned.lastIndexOf("]");
    if (start === -1 || end === -1) return [];
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((t) => (typeof t === "string" ? t.trim() : typeof (t as any)?.title === "string" ? String((t as any).title).trim() : ""))
      .filter((t) => t.length > 0)
      .slice(0, 12);
  } catch {
    return [];
  }
}

const runningGoals = new Set<string>();

/** Plan a goal into tasks via a one-shot planner session (secondary). */
export async function ensureGoalPlan(goalId: string): Promise<Goal | undefined> {
  const goal = await getGoal(goalId);
  if (!goal) return undefined;
  if (goal.tasks.length > 0) return goal;
  const runOpts: SecondaryRunOptions = {
    origin: "goal",
    purpose: `Plan goal: ${goal.title}`,
    goalId,
    instructions: PLANNER_INSTRUCTIONS(goal.title, goal.doneCriteria),
    permissions: { webAccess: false },
    maxMs: 3 * 60_000,
  };
  const res = await runSecondarySession(runOpts);
  const tasks = parseTaskList(res.result);
  if (tasks.length === 0) {
    // Fallback: the goal itself becomes its single task so work can start.
    await setGoalTasks(goalId, [{ title: goal.title }]);
    return getGoal(goalId);
  }
  return setGoalTasks(goalId, tasks.map((title) => ({ title })));
}

/**
 * Execute a goal's tasks sequentially through secondary sessions.
 * Detached from the main conversation — call without awaiting (fire and
 * forget) from chat tools and the Goals page.
 */
export function launchGoalExecution(goalId: string, opts?: { threadId?: string }): void {
  if (runningGoals.has(goalId)) return; // already executing
  runningGoals.add(goalId);
  void (async () => {
    try {
      await executeGoal(goalId, opts);
    } finally {
      runningGoals.delete(goalId);
    }
  })();
}

export function isGoalExecuting(goalId: string): boolean {
  return runningGoals.has(goalId);
}

async function executeGoal(goalId: string, opts?: { threadId?: string }): Promise<void> {
  let goal = await ensureGoalPlan(goalId);
  if (!goal) return;

  await appendEvent({
    kind: "goal_created",
    title: `Goal started: ${goal.title}`,
    detail: goal.tasks.length > 0 ? `${goal.tasks.length} tasks planned` : undefined,
    goalId,
    threadId: opts?.threadId,
  });

  for (const task of goal.tasks) {
    // Re-read in case the user completed/dropped the goal mid-flight.
    const current = await getGoal(goalId);
    if (!current || current.status === "completed" || current.status === "dropped") return;
    if (task.status === "completed") continue;

    const notes = current.tasks.filter((t) => t.status === "completed" && t.note).map((t) => t.note!);
    await updateGoalTask(goalId, task.id, { status: "in_progress", sessionId: undefined });
    await appendEvent({
      kind: "goal_task_started",
      title: task.title,
      goalId,
      taskId: task.id,
      threadId: opts?.threadId,
    });

    const res = await runSecondarySession({
      origin: "goal",
      purpose: `Goal task: ${task.title}`,
      goalId,
      taskId: task.id,
      threadId: opts?.threadId,
      instructions: TASK_INSTRUCTIONS(current, task.title, notes),
      permissions: { runCommands: true, webAccess: true, externalFiles: true },
    });

    const ok = res.status === "completed";
    await updateGoalTask(goalId, task.id, {
      status: ok ? "completed" : "failed",
      note: res.result.slice(0, 500),
    });
    await appendEvent({
      kind: ok ? "goal_task_completed" : "goal_task_failed",
      title: task.title,
      detail: ok ? res.result.slice(0, 300) : `Task failed: ${res.result.slice(0, 250)}`,
      goalId,
      taskId: task.id,
      threadId: opts?.threadId,
    });

    goal = (await getGoal(goalId)) ?? goal;
    if (!ok) {
      // A failed task pauses the goal for the main session to react to.
      await updateGoalStatus(goalId, "awaiting_input");
      await appendEvent({
        kind: "goal_awaiting_input",
        title: `Needs attention: ${goal.title}`,
        detail: `Task failed: ${task.title}`,
        goalId,
        threadId: opts?.threadId,
      });
      return;
    }
  }

  const final = await getGoal(goalId);
  if (final && final.tasks.every((t) => t.status === "completed") && final.status !== "completed" && final.status !== "dropped") {
    await updateGoalStatus(goalId, "completed");
    const p = goalProgress(final);
    await appendEvent({
      kind: "goal_completed",
      title: `Goal completed: ${final.title}`,
      detail: `${p.completed}/${p.total} tasks done`,
      goalId,
      threadId: opts?.threadId,
    });
  }
}

/** Create a goal and immediately hand it to the background pipeline. */
export async function createGoalAndRun(opts: {
  title: string;
  doneCriteria?: string;
  source: string;
  threadId?: string;
}): Promise<{ goalId: string; created: boolean }> {
  const { goal, created } = await createGoal(opts);
  launchGoalExecution(goal.id, { threadId: opts.threadId });
  return { goalId: goal.id, created };
}
