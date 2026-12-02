import { fetchBrowserTabs } from "@/lib/browser/tabs-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/browser/tabs — the agent browser's live tab list, normalised the
 * same way the agent sees it. Client code must go through this route: the
 * DevTools endpoint lives behind `managed-chrome`, which uses Node built-ins
 * and cannot be bundled for the browser.
 */
export async function GET() {
  try {
    const tabs = await fetchBrowserTabs();
    return Response.json({ ok: true, tabs });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ ok: false, error: msg, tabs: [] }, { status: 500 });
  }
}
