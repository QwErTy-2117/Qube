import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

interface UsageWindow {
  label: string;
  usedPercent: number;
  resetsAt: number | null;
}

interface UsageReport {
  providerId: string;
  windows: UsageWindow[];
  source: "local-session";
  unavailableReason?: string;
}

const CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const CLAUDE_CREDENTIALS = "~/.claude/.credentials.json";
const TIMEOUT_MS = 8_000;

function unavailable(providerId: string, reason: string): UsageReport {
  return { providerId, windows: [], source: "local-session", unavailableReason: reason };
}

function percent(value: unknown, fraction = false): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const scaled = fraction ? value * 100 : value;
  return Math.min(100, Math.max(0, Math.round(scaled * 10) / 10));
}

function resetsAt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Seconds since epoch are the published shape; milliseconds are tolerated.
    return value > 10_000_000_000 ? value : value * 1_000;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Read the user's own Claude Code login, read-only.
 *
 * The token is never returned to the caller and never refreshed here: Claude's
 * refresh tokens are single-use, so refreshing from Qube would race the CLI and
 * sign the user out. An expired token simply reports "sign in with Claude Code".
 */
async function claudeToken(): Promise<{ token: string } | { reason: string }> {
  const env = process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim();
  if (env) return { token: env };
  try {
    const raw = await readFile(join(homedir(), ".claude", ".credentials.json"), "utf8");
    const parsed = JSON.parse(raw) as { claudeAiOauth?: { accessToken?: string; expiresAt?: number } };
    const oauth = parsed?.claudeAiOauth;
    if (!oauth?.accessToken) return { reason: `No Claude Code login found in ${CLAUDE_CREDENTIALS}.` };
    if (typeof oauth.expiresAt === "number" && oauth.expiresAt <= Date.now()) {
      return { reason: "Your Claude Code login expired — run `claude` once to refresh it." };
    }
    return { token: oauth.accessToken };
  } catch {
    return { reason: `No Claude Code login found in ${CLAUDE_CREDENTIALS}.` };
  }
}

async function claudeUsage(): Promise<UsageReport> {
  const token = await claudeToken();
  if ("reason" in token) return unavailable("claude", token.reason);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(CLAUDE_USAGE_URL, {
      headers: {
        Authorization: `Bearer ${token.token}`,
        "anthropic-beta": "oauth-2025-04-20",
        Accept: "application/json",
        "User-Agent": "qube",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) {
      return unavailable("claude", "Claude rejected the local login — run `claude` once to refresh it.");
    }
    if (!res.ok) return unavailable("claude", `The usage endpoint answered ${res.status}.`);

    const payload = (await res.json()) as Record<string, unknown>;
    const windows: UsageWindow[] = [];

    const limits = Array.isArray(payload.limits) ? (payload.limits as Array<Record<string, unknown>>) : [];
    for (const entry of limits) {
      const used = percent(entry.percent);
      if (used === null) continue;
      const kind = typeof entry.kind === "string" ? entry.kind : "limit";
      const label =
        kind === "session" ? "Current session" : kind === "weekly_all" ? "Current week" : kind.replace(/_/g, " ");
      windows.push({ label, usedPercent: used, resetsAt: resetsAt(entry.resets_at) });
    }

    if (windows.length === 0) {
      const legacy: Array<[string, string]> = [
        ["five_hour", "Current session"],
        ["seven_day", "Current week"],
        ["seven_day_opus", "Opus week"],
        ["seven_day_sonnet", "Sonnet week"],
      ];
      for (const [key, label] of legacy) {
        const window = payload[key] as Record<string, unknown> | undefined;
        const used = window ? percent(window.utilization, true) : null;
        if (used === null) continue;
        windows.push({ label, usedPercent: used, resetsAt: resetsAt(window?.resets_at) });
      }
    }

    if (windows.length === 0) return unavailable("claude", "The usage endpoint returned no windows.");
    return { providerId: "claude", windows, source: "local-session" };
  } catch {
    return unavailable("claude", "Could not reach the usage endpoint.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Plan allowance for the subscription accounts.
 *
 * The response is the same shape for every account, and an account Qube cannot
 * read reports why rather than failing: usage is a nicety, never a blocker for
 * sending a message.
 */
export async function GET(req: Request) {
  const provider = new URL(req.url).searchParams.get("provider") || "";
  try {
    if (provider === "claude") {
      return NextResponse.json(await claudeUsage(), { headers: NO_STORE });
    }
    if (provider === "chatgpt") {
      return NextResponse.json(
        unavailable("chatgpt", "OpenAI does not expose plan usage to apps; the remaining allowance is only visible in ChatGPT."),
        { headers: NO_STORE },
      );
    }
    return NextResponse.json({ error: "Unknown provider." }, { status: 400, headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(unavailable(provider, message.slice(0, 200)), { headers: NO_STORE });
  }
}
