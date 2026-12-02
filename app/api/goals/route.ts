import { NextResponse } from "next/server";

import { addGoal, listGoals } from "@/lib/goals/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Every goal with the tasks under it, for the Goals page. */
export async function GET() {
  try {
    const goals = await listGoals({ status: "live" });
    return NextResponse.json({ ok: true, goals }, { headers: NO_STORE });
  } catch (error) {
    console.error("[Goals] list failed:", error);
    return NextResponse.json({ ok: false, error: "Could not load goals." }, { status: 500, headers: NO_STORE });
  }
}

/**
 * Add a goal the user described. A live goal with the same title is reused
 * instead of being created twice, so the page can never show a duplicate.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Expected a JSON body." }, { status: 400, headers: NO_STORE });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ ok: false, error: "A goal needs a title." }, { status: 400, headers: NO_STORE });
  }
  if (title.length > 200) {
    return NextResponse.json({ ok: false, error: "That goal title is too long." }, { status: 400, headers: NO_STORE });
  }

  try {
    const { goal, created } = await addGoal({
      title,
      doneCriteria: typeof body.doneCriteria === "string" ? body.doneCriteria : undefined,
      source: "user",
    });
    return NextResponse.json({ ok: true, goal, created }, { status: created ? 201 : 200, headers: NO_STORE });
  } catch (error) {
    console.error("[Goals] add failed:", error);
    return NextResponse.json({ ok: false, error: "Could not add the goal." }, { status: 500, headers: NO_STORE });
  }
}
