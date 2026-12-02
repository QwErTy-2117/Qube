/**
 * WhatsApp through a local bridge.
 *
 * WhatsApp has no official bot API for personal accounts. Every working
 * integration — Baileys, whatsmeow, the official Cloud API for business
 * numbers — needs something Qube does not ship: a Node process holding a live
 * WhatsApp session, or a Meta business account with a phone number.
 *
 * This module is the honest version of that: it detects whether a bridge is
 * configured, reports exactly what is missing, and exposes the same shape the
 * other transports use (`status`, `connect`, `disconnect`, `send`) so wiring a
 * bridge later is a change in one file rather than a new UI.
 *
 * A bridge is configured with `QUBE_WHATSAPP_BRIDGE_URL` pointing at a local
 * HTTP endpoint that speaks the small contract below. Without it, `status()`
 * returns `{ connected: false, reason }` and the UI says so.
 *
 * Bridge contract (all JSON):
 *   GET  /status   -> { connected: boolean, phone?: string, name?: string }
 *   POST /send     -> { chatId: string, text: string } -> { ok: boolean }
 *   POST /disconnect -> { ok: boolean }
 */

import { existsSync } from "node:fs";
import { join } from "node:path";

import { getDataDir } from "@/lib/data-dir";

const STORE = () => join(getDataDir(), ".memory", "whatsapp.json");
const TIMEOUT_MS = 8_000;

export interface WhatsAppStatus {
  connected: boolean;
  phone?: string;
  name?: string;
  /** Why it is not connected, in words the UI can show. */
  reason?: string;
}

export interface WhatsAppConnection {
  /** The bridge's own session marker, not a credential Qube holds. */
  bridge: string;
  phone?: string;
  connectedAt: number;
}

export function whatsappBridgeUrl(): string | null {
  const raw = process.env.QUBE_WHATSAPP_BRIDGE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function whatsappConfigured(): boolean {
  return whatsappBridgeUrl() !== null;
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const base = whatsappBridgeUrl();
  if (!base) throw new Error("No WhatsApp bridge is configured.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`The WhatsApp bridge answered ${res.status}.`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Current state. Never throws: a missing bridge is a normal answer, because
 * most installs will not have one.
 */
export async function whatsappStatus(): Promise<WhatsAppStatus> {
  const base = whatsappBridgeUrl();
  if (!base) {
    return {
      connected: false,
      reason:
        "WhatsApp needs a local messaging bridge (a small service that keeps a WhatsApp session). Qube does not ship one.",
    };
  }
  try {
    const state = await call<{ connected?: boolean; phone?: string; name?: string }>("/status");
    return {
      connected: state?.connected === true,
      phone: typeof state?.phone === "string" ? state.phone : undefined,
      name: typeof state?.name === "string" ? state.name : undefined,
      reason: state?.connected ? undefined : "The bridge is running but no WhatsApp account is linked.",
    };
  } catch (e: any) {
    return { connected: false, reason: e?.message || "The WhatsApp bridge is not answering." };
  }
}

/** Ask the bridge to show its pairing code/QR. Returns what the UI should show. */
export async function connectWhatsApp(): Promise<WhatsAppStatus> {
  const base = whatsappBridgeUrl();
  if (!base) {
    return { connected: false, reason: "Set QUBE_WHATSAPP_BRIDGE_URL to a local bridge first." };
  }
  try {
    await call("/connect", {});
    return await whatsappStatus();
  } catch (e: any) {
    return { connected: false, reason: e?.message || "The bridge could not start pairing." };
  }
}

export async function disconnectWhatsApp(): Promise<void> {
  try {
    await call("/disconnect", {});
  } catch {}
  try {
    const { rm } = await import("node:fs/promises");
    await rm(STORE(), { force: true });
  } catch {}
}

/** Send a message through the bridge to a chat the user already has. */
export async function sendWhatsApp(chatId: string, text: string): Promise<void> {
  const state = await whatsappStatus();
  if (!state.connected) throw new Error(state.reason || "WhatsApp is not connected.");
  await call("/send", { chatId, text: text.slice(0, 4096) });
}

/** True when a bridge is configured, whether or not an account is linked. */
export function whatsappBridgePresent(): boolean {
  return existsSync(join(getDataDir(), ".memory")) && whatsappConfigured();
}