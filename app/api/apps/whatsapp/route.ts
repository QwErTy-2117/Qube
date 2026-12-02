import { NextResponse } from "next/server";

import {
  connectWhatsApp,
  disconnectWhatsApp,
  sendWhatsApp,
  whatsappStatus,
} from "@/lib/apps/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET() {
  try {
    return NextResponse.json({ ok: true, status: await whatsappStatus() }, { headers: NO_STORE });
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
      await disconnectWhatsApp();
      return NextResponse.json({ ok: true, status: await whatsappStatus() }, { headers: NO_STORE });
    }
    if (body.action === "connect" || body.action === "pair") {
      return NextResponse.json({ ok: true, status: await connectWhatsApp() }, { headers: NO_STORE });
    }
    const chatId = typeof body.chatId === "string" ? body.chatId : "";
    const text = typeof body.text === "string" ? body.text : "";
    if (!chatId || !text.trim()) {
      return NextResponse.json({ ok: false, error: "chatId and text are required." }, { status: 400, headers: NO_STORE });
    }
    await sendWhatsApp(chatId, text);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message.slice(0, 300) }, { status: 400, headers: NO_STORE });
  }
}