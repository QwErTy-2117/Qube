import { createRoutine, listRoutines, runDueRoutines, validateRoutineInput } from "@/lib/scheduler/routines";
import { appendEvent } from "@/lib/agent/session-events";

export async function GET() {
  try {
    const routines = await listRoutines();
    return Response.json({ routines });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const valid = validateRoutineInput(body);
    if (!valid) {
      return Response.json({ error: "name, instruction and a valid schedule are required" }, { status: 400 });
    }
    const routine = await createRoutine(valid);
    await appendEvent({
      kind: "goal_created",
      title: `Routine scheduled: ${routine.name}`,
      detail: undefined,
      sessionId: routine.id,
    });
    // Fire soon if the first occurrence is already due.
    void runDueRoutines().catch(() => {});
    return Response.json({ routine }, { status: 201 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
