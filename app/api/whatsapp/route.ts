import { getWhatsApp, setWhatsApp, startWhatsAppLink } from "@/lib/apps/integrations";

export async function GET() {
  try {
    const integration = await getWhatsApp();
    return Response.json({ integration });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

/** "link" starts the pairing flow; the bridge records an honest state. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "link") {
      const integration = await startWhatsAppLink();
      return Response.json({ integration });
    }
    return Response.json({ error: "unsupported action" }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await setWhatsApp({ state: "disconnected" });
    return Response.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
