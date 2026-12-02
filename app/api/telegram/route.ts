import { connectTelegram, disconnectTelegram, getTelegram } from "@/lib/apps/integrations";

export async function GET() {
  try {
    const integration = await getTelegram();
    return Response.json({ integration });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (typeof body.token !== "string" || !body.token.trim()) {
      return Response.json({ error: "A bot token is required." }, { status: 400 });
    }
    const result = await connectTelegram(body.token);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: 400 });
    }
    const integration = await getTelegram();
    return Response.json({ integration });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await disconnectTelegram();
    return Response.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
