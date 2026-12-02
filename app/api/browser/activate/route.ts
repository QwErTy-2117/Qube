import { browserActivateTab } from "@/lib/pi/computer-use";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/browser/activate — make a Chromium target the agent's active tab.
 * Client code must go through this route: activation lives behind
 * `managed-chrome`, which uses Node built-ins and cannot be bundled for the
 * browser.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { targetId?: string };
    const result = await browserActivateTab(String(body.targetId || ""));
    return Response.json(result, { status: result.ok ? 200 : 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ ok: false, id: "", error: msg }, { status: 500 });
  }
}
