import { NextResponse } from "next/server";
import { listEvents, markEventsRead, markAllEventsRead, unreadEvents } from "@/lib/agent/session-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Session events feed — the durable record of what background sessions and
 * the goal pipeline produced. The chat renders unread events inline and the
 * notification manager turns attention-worthy ones into OS notifications.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const since = Number(url.searchParams.get("since") ?? "0") || 0;
    const limit = Number(url.searchParams.get("limit") ?? "100") || 100;
    const events = await listEvents({ since, limit: Math.min(200, limit) });
    const unread = await unreadEvents();
    return NextResponse.json({
      events,
      unreadCount: unread.length,
    });
  } catch (e) {
    console.error("[api/events] list failed", e);
    return NextResponse.json({ events: [], unreadCount: 0 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.all === true) {
      const n = await markAllEventsRead();
      return NextResponse.json({ marked: n });
    }
    const ids: string[] = Array.isArray(body?.ids) ? body.ids.filter((x: unknown) => typeof x === "string") : [];
    const n = await markEventsRead(ids);
    return NextResponse.json({ marked: n });
  } catch (e) {
    console.error("[api/events] mark failed", e);
    return NextResponse.json({ marked: 0 }, { status: 500 });
  }
}
