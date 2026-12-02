import { NextResponse } from "next/server";

import { connectTelegram, disconnectTelegram, telegramStatus } from "@/lib/apps/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET() {
  try {
    return NextResponse.json({ ok: true, status: await telegramStatus() }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message.slice(0, 300) }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Expected a JSON body." }, { status: 400, headers: NO_STORE });
  }
  try {
    if (body.action === "disconnect") {
      await disconnectTelegram();
      return NextResponse.json({ ok: true, status: { connected: false } }, { headers: NO_STORE });
    }
    const token = typeof body.token === "string" ? body.token : "";
    if (!token.trim()) {
      return NextResponse.json({ ok: false, error: "A bot token is required." }, { status: 400, headers: NO_STORE });
    }
    const status = await connectTelegram(token);
    return NextResponse.json({ ok: true, status }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message.slice(0, 300) }, { status: 400, headers: NO_STORE });
  }
}
