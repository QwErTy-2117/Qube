/**
 * First-party integration store — GitHub, Telegram, WhatsApp.
 *
 * Adapted from OpenBot's connector services (src/main/github-connector-service,
 * messaging channels) for Qube's local-first server: secrets live under
 * `.memory/` only, never synced. Connection actions are validated against the
 * real provider APIs (api.github.com, api.telegram.org).
 */

import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getDataDir } from "@/lib/data-dir";

const FILE = () => join(getDataDir(), ".memory", "integrations.json");

export type GitHubState = "disconnected" | "pending" | "connected" | "expired";

export interface GitHubIntegration {
  state: GitHubState;
  login?: string;
  avatarUrl?: string | null;
  token?: string;
  tokenExpiresAt?: number | null;
  /** Device-flow session in progress. */
  device?: {
    deviceCode: string;
    userCode: string;
    verificationUri: string;
    expiresAt: number;
    intervalMs: number;
  };
  lastError?: string | null;
  connectedAt?: number;
}

export interface TelegramIntegration {
  connected: boolean;
  botId?: number;
  botUsername?: string;
  botName?: string;
  token?: string;
  lastError?: string | null;
  connectedAt?: number;
}

export type WhatsAppState = "disconnected" | "linking" | "connected" | "bridge_unavailable";

export interface WhatsAppIntegration {
  state: WhatsAppState;
  number?: string;
  lastError?: string | null;
  connectedAt?: number;
}

interface IntegrationsFile {
  version: number;
  github?: GitHubIntegration;
  telegram?: TelegramIntegration;
  whatsapp?: WhatsAppIntegration;
}

async function read(): Promise<IntegrationsFile> {
  try {
    if (!existsSync(FILE())) return { version: 1 };
    return JSON.parse(await readFile(FILE(), "utf-8")) as IntegrationsFile;
  } catch {
    return { version: 1 };
  }
}

async function write(data: IntegrationsFile): Promise<void> {
  const dir = join(getDataDir(), ".memory");
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
  const tmp = `${FILE()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
  await rename(tmp, FILE());
}

/* ----------------------------- GitHub ----------------------------- */

export async function getGitHub(): Promise<GitHubIntegration> {
  const data = await read();
  const gh = data.github ?? { state: "disconnected" as const };
  // Expire stale pending device sessions and expiring tokens.
  if (gh.state === "pending" && gh.device && gh.device.expiresAt <= Date.now()) {
    return { ...gh, state: "expired", device: undefined, lastError: "Sign-in timed out" };
  }
  return gh;
}

export async function setGitHub(patch: GitHubIntegration): Promise<void> {
  const data = await read();
  data.github = patch;
  await write(data);
}

/** Public client id for the GitHub device flow (optional, env-provided). */
export function githubClientId(): string | null {
  return process.env.QUBE_GITHUB_CLIENT_ID || process.env.GITHUB_CLIENT_ID || null;
}

export async function getGitHubRepos(): Promise<{
  total: number;
  repositories: { fullName: string; private: boolean; updatedAt?: string }[];
  error: string | null;
}> {
  const gh = await getGitHub();
  if (gh.state !== "connected" || !gh.token) {
    return { total: 0, repositories: [], error: null };
  }
  try {
    const res = await fetch("https://api.github.com/user/repos?per_page=100&sort=updated", {
      headers: {
        Authorization: `Bearer ${gh.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Qube",
      },
    });
    if (!res.ok) {
      if (res.status === 401) {
        await setGitHub({ ...gh, state: "expired", lastError: "Token expired or revoked" });
        return { total: 0, repositories: [], error: "Token expired or revoked" };
      }
      return { total: 0, repositories: [], error: `GitHub API error ${res.status}` };
    }
    const list = (await res.json()) as {
      full_name: string;
      private: boolean;
      updated_at?: string;
    }[];
    return {
      total: list.length,
      repositories: list.map((r) => ({ fullName: r.full_name, private: !!r.private, updatedAt: r.updated_at })),
      error: null,
    };
  } catch (e) {
    return { total: 0, repositories: [], error: e instanceof Error ? e.message : String(e) };
  }
}

/* ---------------------------- Telegram ---------------------------- */

export async function getTelegram(): Promise<TelegramIntegration> {
  return (await read()).telegram ?? { connected: false };
}

export async function connectTelegram(token: string): Promise<{ ok: boolean; error?: string; bot?: { id: number; username?: string; name?: string } }> {
  const clean = token.trim();
  if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(clean)) {
    return { ok: false, error: "That doesn't look like a bot token (format: 123456789:ABC…)." };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${clean}/getMe`, { signal: AbortSignal.timeout(15_000) });
    const body = (await res.json()) as {
      ok: boolean;
      result?: { id: number; username?: string; first_name?: string };
      description?: string;
    };
    if (!body.ok || !body.result) {
      return { ok: false, error: body.description || "Telegram rejected this token." };
    }
    const integration: TelegramIntegration = {
      connected: true,
      botId: body.result.id,
      botUsername: body.result.username,
      botName: body.result.first_name,
      token: clean,
      lastError: null,
      connectedAt: Date.now(),
    };
    const data = await read();
    data.telegram = integration;
    await write(data);
    return { ok: true, bot: { id: integration.botId!, username: integration.botUsername, name: integration.botName } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function disconnectTelegram(): Promise<void> {
  const data = await read();
  data.telegram = { connected: false };
  await write(data);
}

/* ---------------------------- WhatsApp ---------------------------- */

export async function getWhatsApp(): Promise<WhatsAppIntegration> {
  return (await read()).whatsapp ?? { state: "disconnected" as const };
}

export async function setWhatsApp(patch: WhatsAppIntegration): Promise<void> {
  const data = await read();
  data.whatsapp = patch;
  await write(data);
}

/**
 * The WhatsApp device bridge (OpenBot pairs via a WhatsApp-Web relay in its
 * desktop process) is not bundled with Qube's local server. The link attempt
 * records the honest bridge_unavailable state the panel renders.
 */
export async function startWhatsAppLink(): Promise<WhatsAppIntegration> {
  const next: WhatsAppIntegration = {
    state: "bridge_unavailable",
    lastError: "The WhatsApp bridge is not configured on this machine.",
  };
  await setWhatsApp(next);
  return next;
}
