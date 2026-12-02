import { NextResponse } from "next/server";

import {
  disconnectGitHub,
  githubStatus,
  listGitHubRepositories,
  pollGitHubLogin,
  startGitHubLogin,
} from "@/lib/apps/github";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Connection state plus the repositories the account can reach. */
export async function GET() {
  try {
    const status = await githubStatus();
    const repositories = status.connected ? await listGitHubRepositories() : [];
    return NextResponse.json({ ok: true, status, repositories }, { headers: NO_STORE });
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

  const action = typeof body.action === "string" ? body.action : "";

  try {
    if (action === "start") {
      const start = await startGitHubLogin();
      return NextResponse.json({ ok: true, start }, { headers: NO_STORE });
    }
    if (action === "poll") {
      const deviceCode = typeof body.deviceCode === "string" ? body.deviceCode : "";
      if (!deviceCode) {
        return NextResponse.json({ ok: false, error: "deviceCode is required." }, { status: 400, headers: NO_STORE });
      }
      const poll = await pollGitHubLogin(deviceCode);
      return NextResponse.json({ ok: true, poll }, { headers: NO_STORE });
    }
    if (action === "disconnect") {
      await disconnectGitHub();
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400, headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message.slice(0, 300) }, { status: 500, headers: NO_STORE });
  }
}
