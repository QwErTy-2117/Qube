import { NextResponse } from "next/server";
import {
  getGoal,
  updateGoalStatus,
  deleteGoal,
  goalProgress,
} from "@/lib/goals/goals";
import { launchGoalExecution } from "@/lib/agent/goal-runner";
import { appendEvent } from "@/lib/agent/session-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const goal = await getGoal(id);
  if (!goal) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({
    goal: {
      ...goal,
      progress: goalProgress(goal),
    },
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const status = typeof body?.status === "string" ? body.status : "";
  const valid = ["active", "awaiting_input", "completed", "dropped"];
  if (!valid.includes(status)) {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }
  const goal = await updateGoalStatus(id, status as never);
  if (!goal) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (status === "completed") {
    await appendEvent({
      kind: "goal_completed",
      title: `Goal completed: ${goal.title}`,
      goalId: id,
    });
  } else if (status === "active") {
    // Resuming a goal: hand it back to the background pipeline.
    launchGoalExecution(id);
  }
  return NextResponse.json({ goal: { ...goal, progress: goalProgress(goal) } });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const ok = await deleteGoal(id);
  if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
