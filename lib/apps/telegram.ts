/**
 * Telegram as a bot the user owns.
 *
 * Qube only needs the bot token: it can send the user a message when a job
 * finishes and read the replies the user sends back. The token is validated
 * with `getMe` before it is stored, so a typo fails at connect time instead of
 * silently never delivering anything.
 */

import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { getDataDir } from "@/lib/data-dir";

const STORE = () => join(getDataDir(), ".memory", "telegram.json");
const TIMEOUT_MS = 10_000;

export interface TelegramConnection {
  token: string;
  botId?: string;
  username?: string;
  connectedAt: number;
}

export interface TelegramStatus {
  connected: boolean;
  username?: string;
  reason?: string;
}

async function readConnection(): Promise<TelegramConnection | null> {
  try {
    if (!existsSync(STORE())) return null;
    const parsed = JSON.parse(await readFile(STORE(), "utf8")) as TelegramConnection;
    return typeof parsed?.token === "string" && parsed.token ? parsed : null;
  } catch {
    return null;
  }
}

async function writeConnection(connection: TelegramConnection): Promise<void> {
  const dir = join(getDataDir(), ".memory");
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
  await writeFile(STORE(), JSON.stringify(connection), { encoding: "utf8", mode: 0o600 });
  try {
    await chmod(STORE(), 0o600);
  } catch {}
}

async function call(token: string, method: string, body?: unknown): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    const payload = (await res.json().catch(() => null)) as { ok?: boolean; result?: any; description?: string } | null;
    if (!res.ok || !payload?.ok) throw new Error(payload?.description || `Telegram answered ${res.status}.`);
    return payload.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function telegramStatus(): Promise<TelegramStatus> {
  const connection = await readConnection();
  if (!connection) return { connected: false };
  return { connected: true, username: connection.username };
}

/** Validate and store a bot token. Never returns the token. */
export async function connectTelegram(token: string): Promise<TelegramStatus> {
  const trimmed = token.trim();
  if (!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    throw new Error("That does not look like a bot token. Copy it from @BotFather.");
  }
  const me = await call(trimmed, "getMe");
  await writeConnection({
    token: trimmed,
    botId: me?.id ? String(me.id) : undefined,
    username: typeof me?.username === "string" ? me.username : undefined,
    connectedAt: Date.now(),
  });
  return { connected: true, username: me?.username };
}

export async function disconnectTelegram(): Promise<void> {
  try {
    await rm(STORE(), { force: true });
  } catch {}
}

/** Send a message to a chat the user has already started. */
export async function sendTelegram(chatId: string, text: string): Promise<void> {
  const connection = await readConnection();
  if (!connection) throw new Error("Telegram is not connected.");
  await call(connection.token, "sendMessage", { chat_id: chatId, text: text.slice(0, 4096) });
}
