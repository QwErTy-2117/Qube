/**
 * Browser-side client for the session-event feed (thin fetch wrappers).
 * Server logic lives in lib/agent/session-events.ts; this module only
 * exists so client components never import node:fs.
 */

export type SessionEventKind =
  | "goal_created"
  | "goal_task_started"
  | "goal_task_completed"
  | "goal_task_failed"
  | "goal_completed"
  | "goal_awaiting_input"
  | "background_result"
  | "routine_started"
  | "routine_completed"
  | "routine_failed"
  | "question"
  | "permission";

export type SessionEvent = {
  id: string;
  kind: SessionEventKind;
  title: string;
  detail?: string;
  goalId?: string;
  taskId?: string;
  sessionId?: string;
  threadId?: string;
  createdAt: number;
  readAt?: number;
};

export async function listEvents(since = 0, limit = 100): Promise<SessionEvent[]> {
  try {
    const res = await fetch(`/api/events?since=${since}&limit=${limit}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.events) ? data.events : [];
  } catch {
    return [];
  }
}

export async function unreadEvents(): Promise<number> {
  try {
    const res = await fetch("/api/events", { cache: "no-store" });
    if (!res.ok) return 0;
    const data = await res.json();
    return typeof data?.unreadCount === "number" ? data.unreadCount : 0;
  } catch {
    return 0;
  }
}

export async function markEventsRead(ids: string[]): Promise<void> {
  try {
    await fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
  } catch {}
}

export async function markAllEventsRead(): Promise<void> {
  try {
    await fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
  } catch {}
}
