import { NextResponse } from "next/server";
import { listGoals, createGoal, goalProgress, type Goal } from "@/lib/goals/goals";
import { launchGoalExecution, isGoalExecuting } from "@/lib/agent/goal-runner";
import { appendEvent } from "@/lib/agent/session-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Serialize a goal for the UI: adds computed progress + execution state. */
export function serializeGoal(g: Goal) {
  return {
    ...g,
    progress: goalProgress(g),
    executing: isGoalExecuting(g.id),
  };
}

export async function GET() {
  try {
    const goals = await listGoals({ includeDropped: false });
    return NextResponse.json({ goals: goals.map(serializeGoal) });
  } catch (e) {
    console.error("[api/goals] list failed", e);
    return NextResponse.json({ goals: [] });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const doneCriteria = typeof body?.doneCriteria === "string" ? body.doneCriteria.trim() : undefined;
    if (!title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 });
    }
    const { goal, created } = await createGoal({ title, doneCriteria, source: "goals-page" });
    if (created) {
      await appendEvent({
        kind: "goal_created",
        title: `New goal: ${goal.title}`,
        goalId: goal.id,
      });
      // Background pipeline plans + executes tasks via secondary sessions.
      launchGoalExecution(goal.id);
    }
    return NextResponse.json({ goal: serializeGoal(goal), created });
  } catch (e) {
    console.error("[api/goals] create failed", e);
    return NextResponse.json({ error: "create failed" }, { status: 500 });
  }
}
