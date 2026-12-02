import { deleteRoutine, updateRoutine } from "@/lib/scheduler/routines";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const patch: Parameters<typeof updateRoutine>[1] = {};
    if (typeof body.name === "string") patch.name = body.name;
    if (typeof body.instruction === "string") patch.instruction = body.instruction;
    if (body.schedule) patch.schedule = body.schedule;
    if (body.status === "active" || body.status === "paused") patch.status = body.status;
    const routine = await updateRoutine(id, patch);
    if (!routine) return Response.json({ error: "not found" }, { status: 404 });
    return Response.json({ routine });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const ok = await deleteRoutine(id);
    if (!ok) return Response.json({ error: "not found" }, { status: 404 });
    return Response.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
