/**
 * Secondary sessions — background workers on behalf of the main session.
 *
 * The architecture (see docs/ARCHITECTURE.md):
 *
 *   Main session  ── the continuous user conversation. Never blocks on
 *                    background work; stays responsive.
 *   Secondary     ── invisible headless sessions. Spawned by the main agent
 *   sessions        (delegate tool), by the Goals system (goal execution),
 *                    and by the scheduler/heartbeat (scheduled work). They
 *                    NEVER respond to the user directly: results go to the
 *                    session-event feed and the goal store; the main session
 *                    decides what is worth surfacing.
 *
 * Sessions are tracked durably (`.memory/sessions.json`) so progress and
 * results survive restarts. Execution reuses the proven headless Pi task
 * runner (same tools/permissions model as scheduled tasks) — it already
 * runs detached from any HTTP request, so background work can never make
 * the main chat wait.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getDataDir } from "@/lib/data-dir";
import { appendEvent } from "./session-events";

export type SessionKind = "main" | "secondary";
export type SessionStatus = "idle" | "running" | "completed" | "failed" | "stopped";
export type SessionOrigin = "delegate" | "goal" | "scheduler" | "heartbeat";

export interface AgentSession {
  id: string;
  kind: SessionKind;
  status: SessionStatus;
  origin: SessionOrigin;
  /** Short label shown in internals (never user-facing UI). */
  purpose: string;
  goalId?: string;
  taskId?: string;
  threadId?: string;
  createdAt: number;
  updatedAt: number;
  lastResult?: string;
  lastError?: string;
}

const FILE = () => join(getDataDir(), ".memory", "sessions.json");
const MAX_SESSIONS = 300;

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

async function ensureDir() {
  const dir = join(getDataDir(), ".memory");
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
}

async function loadAll(): Promise<AgentSession[]> {
  await ensureDir();
  if (!existsSync(FILE())) return [];
  try {
    const parsed = JSON.parse(await readFile(FILE(), "utf-8"));
    return Array.isArray(parsed?.items) ? (parsed.items as AgentSession[]) : [];
  } catch {
    return [];
  }
}

async function saveAll(items: AgentSession[]): Promise<void> {
  await ensureDir();
  const bounded = items.slice(-MAX_SESSIONS);
  await writeFile(FILE(), JSON.stringify({ version: 1, items: bounded }, null, 2), "utf-8");
}

/** Ensure exactly one durable main-session record exists (the conversation). */
export async function ensureMainSession(threadId?: string): Promise<AgentSession> {
  const items = await loadAll();
  let main = items.find((s) => s.kind === "main");
  if (!main) {
    main = {
      id: "main",
      kind: "main",
      status: "idle",
      origin: "delegate",
      purpose: "Main conversation with the user",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    items.push(main);
  }
  if (threadId && main.threadId !== threadId) {
    main.threadId = threadId;
    main.updatedAt = Date.now();
  }
  await saveAll(items);
  return main;
}

export async function registerSession(opts: {
  origin: SessionOrigin;
  purpose: string;
  goalId?: string;
  taskId?: string;
  threadId?: string;
}): Promise<AgentSession> {
  const items = await loadAll();
  const session: AgentSession = {
    id: newId("sec"),
    kind: "secondary",
    status: "running",
    origin: opts.origin,
    purpose: opts.purpose.slice(0, 200),
    goalId: opts.goalId,
    taskId: opts.taskId,
    threadId: opts.threadId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  items.push(session);
  await saveAll(items);
  return session;
}

export async function finishSession(
  id: string,
  patch: { status: SessionStatus; result?: string; error?: string },
): Promise<void> {
  const items = await loadAll();
  const s = items.find((x) => x.id === id);
  if (!s) return;
  s.status = patch.status;
  s.updatedAt = Date.now();
  if (patch.result !== undefined) s.lastResult = patch.result.slice(0, 4000);
  if (patch.error !== undefined) s.lastError = patch.error.slice(0, 2000);
  await saveAll(items);
}

export async function listSessions(): Promise<AgentSession[]> {
  return loadAll();
}

export async function activeSessions(): Promise<AgentSession[]> {
  const items = await loadAll();
  return items.filter((s) => s.status === "running");
}

export async function stopSession(id: string): Promise<boolean> {
  const items = await loadAll();
  const s = items.find((x) => x.id === id);
  if (!s) return false;
  s.status = "stopped";
  s.updatedAt = Date.now();
  await saveAll(items);
  cancelSessionRun(id);
  return true;
}

// ---------------------------------------------------------------------------
// Execution — headless, detached from the main conversation.
// ---------------------------------------------------------------------------

const running = new Map<string, AbortController>();

export function cancelSessionRun(id: string): boolean {
  const ac = running.get(id);
  if (!ac) return false;
  ac.abort(new Error("secondary session stopped"));
  running.delete(id);
  return true;
}

export function isSessionRunning(id: string): boolean {
  return running.has(id);
}

export interface SecondaryRunOptions {
  purpose: string;
  instructions: string;
  origin: SessionOrigin;
  goalId?: string;
  taskId?: string;
  threadId?: string;
  /** Permission gates for the headless run (same model as scheduled tasks). */
  permissions?: {
    runCommands?: boolean;
    destructiveCommands?: boolean;
    externalFiles?: boolean;
    webAccess?: boolean;
  };
  /** cap in ms (default 15 min). */
  maxMs?: number;
}

/**
 * Run a secondary session to completion. Fire-and-forget by contract:
 * callers should NOT await this on the main conversation path (use
 * `void runSecondarySession(...)`); the returned promise is for tests and
 * the goal runner which orchestrates multiple tasks.
 */
export async function runSecondarySession(
  opts: SecondaryRunOptions,
): Promise<{ sessionId: string; status: "completed" | "failed" | "stopped"; result: string }> {
  const session = await registerSession({
    origin: opts.origin,
    purpose: opts.purpose,
    goalId: opts.goalId,
    taskId: opts.taskId,
    threadId: opts.threadId,
  });
  const ac = new AbortController();
  running.set(session.id, ac);
  const maxMs = opts.maxMs ?? 15 * 60_000;
  const timeout = setTimeout(() => ac.abort(new Error("secondary session timeout")), maxMs);
  try {
    const { executeSecondaryTask } = await import("@/lib/pi/secondary-task");
    const result = await executeSecondaryTask({
      sessionId: session.id,
      instructions: opts.instructions,
      signal: ac.signal,
      permissions: {
        runCommands: opts.permissions?.runCommands ?? false,
        destructiveCommands: opts.permissions?.destructiveCommands ?? false,
        externalFiles: opts.permissions?.externalFiles ?? false,
        webAccess: opts.permissions?.webAccess ?? true,
      },
    });
    const status = result.status === "success" ? "completed" : "failed";
    await finishSession(session.id, {
      status: ac.signal.aborted ? "stopped" : status,
      result: result.output,
      error: result.status === "error" ? result.output : undefined,
    });
    return { sessionId: session.id, status: ac.signal.aborted ? "stopped" : status, result: result.output };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await finishSession(session.id, { status: "failed", error: msg });
    return { sessionId: session.id, status: "failed", result: msg };
  } finally {
    clearTimeout(timeout);
    running.delete(session.id);
  }
}

/** Fire-and-forget convenience; emits a background_result event on finish. */
export function spawnSecondarySession(opts: SecondaryRunOptions & { announce?: boolean }): { sessionId: string } {
  const sessionIdRef = { current: "" };
  void (async () => {
    try {
      const res = await runSecondarySession(opts);
      sessionIdRef.current = res.sessionId;
      if (opts.announce !== false) {
        await appendEvent({
          kind: "background_result",
          title: opts.purpose,
          detail:
            res.status === "completed"
              ? res.result.slice(0, 400)
              : `Secondary session failed: ${res.result.slice(0, 300)}`,
          sessionId: res.sessionId,
          goalId: opts.goalId,
          threadId: opts.threadId,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await finishSession(sessionIdRef.current, { status: "failed", error: msg }).catch(() => {});
    }
  })();
  return { sessionId: sessionIdRef.current };
}
