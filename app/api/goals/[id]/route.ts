import { NextResponse } from "next/server";

import {
  addGoalTask,
  deleteGoal,
  getGoal,
  removeGoalTask,
  setGoalStatus,
  setGoalTaskStatus,
  type GoalStatus,
} from "@/lib/goals/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

const STATUSES: readonly GoalStatus[] = ["open", "in_progress", "done", "dropped"];

function isStatus(value: unknown): value is GoalStatus {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const goal = await getGoal(id);
    if (!goal) {
      return NextResponse.json({ ok: false, error: "Goal not found." }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, goal }, { headers: NO_STORE });
  } catch (error) {
    console.error("[Goals] get failed:", error);
    return NextResponse.json({ ok: false, error: "Could not load the goal." }, { status: 500, headers: NO_STORE });
  }
}

/**
 * One endpoint for the edits the Goals page makes: tick a goal or a task,
 * rename nothing (titles are the user's words), add or remove a step.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Expected a JSON body." }, { status: 400, headers: NO_STORE });
  }

  const action = typeof body.action === "string" ? body.action : "set_status";

  try {
    switch (action) {
      case "set_status": {
        if (!isStatus(body.status)) {
          return NextResponse.json({ ok: false, error: "Unknown goal status." }, { status: 400, headers: NO_STORE });
        }
        const ok = await setGoalStatus(id, body.status);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "Goal not found." }, { status: 404, headers: NO_STORE });
        }
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }
      case "add_task": {
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title) {
          return NextResponse.json({ ok: false, error: "A task needs a title." }, { status: 400, headers: NO_STORE });
        }
        const { task, created } = await addGoalTask(id, { title, source: "user" });
        if (!task) {
          return NextResponse.json({ ok: false, error: "Goal not found." }, { status: 404, headers: NO_STORE });
        }
        return NextResponse.json({ ok: true, task, created }, { headers: NO_STORE });
      }
      case "set_task_status": {
        const taskId = typeof body.taskId === "string" ? body.taskId : "";
        if (!taskId || !isStatus(body.status)) {
          return NextResponse.json({ ok: false, error: "taskId and status are required." }, { status: 400, headers: NO_STORE });
        }
        const ok = await setGoalTaskStatus(taskId, body.status);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "Task not found." }, { status: 404, headers: NO_STORE });
        }
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }
      case "remove_task": {
        const taskId = typeof body.taskId === "string" ? body.taskId : "";
        if (!taskId) {
          return NextResponse.json({ ok: false, error: "taskId is required." }, { status: 400, headers: NO_STORE });
        }
        const ok = await removeGoalTask(taskId);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "Task not found." }, { status: 404, headers: NO_STORE });
        }
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }
      default:
        return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400, headers: NO_STORE });
    }
  } catch (error) {
    console.error("[Goals] patch failed:", error);
    return NextResponse.json({ ok: false, error: "Could not update the goal." }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const ok = await deleteGoal(id);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Goal not found." }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("[Goals] delete failed:", error);
    return NextResponse.json({ ok: false, error: "Could not delete the goal." }, { status: 500, headers: NO_STORE });
  }
}
