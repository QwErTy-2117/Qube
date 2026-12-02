/**
 * GitHub as a GitHub App, not as a Composio toolkit.
 *
 * The connection is GitHub's own device flow: Qube asks GitHub for a code, the
 * user approves it in a browser, and Qube polls until the token arrives. The
 * token is written to the local data directory with owner-only permissions and
 * never leaves the machine or reaches the renderer.
 *
 * The App's client id is configuration, not code: a self-hosted Qube must use
 * its own GitHub App, so `QUBE_GITHUB_CLIENT_ID` is required and the UI says so
 * when it is missing instead of starting a flow that cannot finish.
 */

import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { getDataDir } from "@/lib/data-dir";

const STORE = () => join(getDataDir(), ".memory", "github-app.json");
const DEVICE_CODE_URL = "https://github.com/login/device/code";
const TOKEN_URL = "https://github.com/login/oauth/access_token";
const API = "https://api.github.com";
const TIMEOUT_MS = 12_000;

export interface GitHubConfig {
  clientId: string;
  clientSecret?: string;
  slug?: string;
}

export interface GitHubConnection {
  token: string;
  login?: string;
  name?: string;
  avatarUrl?: string;
  scopes?: string;
  connectedAt: number;
}

export interface GitHubStatus {
  available: boolean;
  connected: boolean;
  login?: string;
  name?: string;
  avatarUrl?: string;
  reason?: string;
}

export interface DeviceLoginStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export type DeviceLoginPoll =
  | { status: "pending" }
  | { status: "connected"; login?: string; name?: string; avatarUrl?: string }
  | { status: "expired" }
  | { status: "error"; message: string };

export function githubConfig(env: NodeJS.ProcessEnv = process.env): GitHubConfig | null {
  const clientId = env.QUBE_GITHUB_CLIENT_ID?.trim() || "";
  if (!/^[A-Za-z0-9.]+$/.test(clientId)) return null;
  return {
    clientId,
    clientSecret: env.QUBE_GITHUB_CLIENT_SECRET?.trim() || undefined,
    slug: env.QUBE_GITHUB_APP_SLUG?.trim() || undefined,
  };
}

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function readConnection(): Promise<GitHubConnection | null> {
  try {
    if (!existsSync(STORE())) return null;
    const raw = await readFile(STORE(), "utf8");
    const parsed = JSON.parse(raw) as GitHubConnection;
    return typeof parsed?.token === "string" && parsed.token ? parsed : null;
  } catch {
    return null;
  }
}

async function writeConnection(connection: GitHubConnection): Promise<void> {
  const dir = join(getDataDir(), ".memory");
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
  await writeFile(STORE(), JSON.stringify(connection), { encoding: "utf8", mode: 0o600 });
  try {
    await chmod(STORE(), 0o600);
  } catch {}
}

export async function githubStatus(): Promise<GitHubStatus> {
  const config = githubConfig();
  const connection = await readConnection();
  if (!config) {
    return {
      available: false,
      connected: Boolean(connection),
      reason: "Set QUBE_GITHUB_CLIENT_ID to the client id of your own GitHub App.",
    };
  }
  if (!connection) return { available: true, connected: false };
  return {
    available: true,
    connected: true,
    login: connection.login,
    name: connection.name,
    avatarUrl: connection.avatarUrl,
  };
}

/** Start the device flow. The code is shown to the user; nothing is stored yet. */
export async function startGitHubLogin(): Promise<DeviceLoginStart> {
  const config = githubConfig();
  if (!config) throw new Error("GitHub is not configured for this install.");

  const body = new URLSearchParams({ client_id: config.clientId, scope: "repo read:user" });
  const started = await withTimeout(async (signal) => {
    const res = await fetch(DEVICE_CODE_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`GitHub refused the sign-in request (${res.status}).`);
    return (await res.json()) as {
      device_code: string;
      user_code: string;
      verification_uri: string;
      expires_in: number;
      interval: number;
    };
  });

  return {
    deviceCode: started.device_code,
    userCode: started.user_code,
    verificationUri: started.verification_uri,
    expiresIn: started.expires_in,
    interval: Math.max(5, started.interval || 5),
  };
}

/** Advance the device flow by one poll. */
export async function pollGitHubLogin(deviceCode: string): Promise<DeviceLoginPoll> {
  const config = githubConfig();
  if (!config) return { status: "error", message: "GitHub is not configured for this install." };

  const body = new URLSearchParams({
    client_id: config.clientId,
    device_code: deviceCode,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
  });
  if (config.clientSecret) body.set("client_secret", config.clientSecret);

  const payload = await withTimeout(async (signal) => {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
    return (await res.json()) as {
      access_token?: string;
      token_type?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };
  });

  if (payload.access_token) {
    const user = await fetchViewer(payload.access_token);
    await writeConnection({
      token: payload.access_token,
      scopes: payload.scope,
      login: user?.login,
      name: user?.name,
      avatarUrl: user?.avatar_url,
      connectedAt: Date.now(),
    });
    return { status: "connected", login: user?.login, name: user?.name, avatarUrl: user?.avatar_url };
  }

  switch (payload.error) {
    case "authorization_pending":
    case "slow_down":
      return { status: "pending" };
    case "expired_token":
    case "code_expired":
      return { status: "expired" };
    case "access_denied":
      return { status: "expired" };
    default:
      return { status: "error", message: payload.error_description || payload.error || "GitHub did not complete the sign-in." };
  }
}

interface GitHubViewer {
  login?: string;
  name?: string;
  avatar_url?: string;
}

async function fetchViewer(token: string): Promise<GitHubViewer | null> {
  try {
    return await withTimeout(async (signal) => {
      const res = await fetch(`${API}/user`, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` },
        signal,
        cache: "no-store",
      });
      if (!res.ok) return null;
      return (await res.json()) as GitHubViewer;
    });
  } catch {
    return null;
  }
}

export interface GitHubRepository {
  fullName: string;
  private: boolean;
  defaultBranch?: string;
  canPush: boolean;
}

/** The repositories this token can see, newest activity first. */
export async function listGitHubRepositories(): Promise<GitHubRepository[]> {
  const connection = await readConnection();
  if (!connection) return [];
  try {
    return await withTimeout(async (signal) => {
      const res = await fetch(`${API}/user/repos?per_page=100&sort=updated`, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${connection.token}` },
        signal,
        cache: "no-store",
      });
      if (!res.ok) return [];
      const repos = (await res.json()) as Array<{
        full_name: string;
        private: boolean;
        default_branch?: string;
        permissions?: { push?: boolean };
      }>;
      return repos.map((repo) => ({
        fullName: repo.full_name,
        private: repo.private,
        defaultBranch: repo.default_branch,
        canPush: repo.permissions?.push === true,
      }));
    });
  } catch {
    return [];
  }
}

export async function disconnectGitHub(): Promise<void> {
  try {
    await rm(STORE(), { force: true });
  } catch {}
}

/** Server-side only: the token used by GitHub tools. */
export async function githubToken(): Promise<string | null> {
  return (await readConnection())?.token ?? null;
}
