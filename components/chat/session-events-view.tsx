"use client";

/**
 * Session events in the transcript (OpenBot's session-event pattern).
 *
 * Background sessions never post chat bubbles themselves; the main chat
 * renders their results as small, quiet markers between messages so the
 * user stays informed without noise: goal/task completions, background
 * results, and items that need attention. Rendered events are marked read.
 */

import { useEffect, useRef, useState, type FC } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon, ListTodoIcon, SparklesIcon, AlertCircleIcon, BellIcon, ClockIcon } from "lucide-react";
import { listEvents, markEventsRead, type SessionEvent } from "@/lib/agent/session-events-client";

const KIND_META: Record<
  string,
  { icon: FC<{ className?: string; style?: React.CSSProperties }>; tint: string; label: string }
> = {
  goal_created: { icon: SparklesIcon, tint: "var(--qube-accent)", label: "Goal started" },
  goal_task_completed: { icon: CheckIcon, tint: "var(--qube-success)", label: "Task completed" },
  goal_task_started: { icon: ListTodoIcon, tint: "var(--qube-text-muted)", label: "Task started" },
  goal_task_failed: { icon: AlertCircleIcon, tint: "var(--qube-danger)", label: "Task failed" },
  goal_completed: { icon: CheckIcon, tint: "var(--qube-success)", label: "Goal completed" },
  goal_awaiting_input: { icon: AlertCircleIcon, tint: "var(--openbot-warning)", label: "Needs your input" },
  background_result: { icon: SparklesIcon, tint: "var(--qube-accent)", label: "Background update" },
  routine_started: { icon: ClockIcon, tint: "var(--qube-text-muted)", label: "Routine started" },
  routine_completed: { icon: CheckIcon, tint: "var(--qube-success)", label: "Routine completed" },
  routine_failed: { icon: AlertCircleIcon, tint: "var(--qube-danger)", label: "Routine failed" },
  question: { icon: BellIcon, tint: "var(--qube-question-option)", label: "Question" },
  permission: { icon: BellIcon, tint: "var(--openbot-warning)", label: "Approval needed" },
};

const POLL_MS = 5000;

/** True when the document is visible (skip marking read while hidden). */
function isVisible(): boolean {
  try {
    return document.visibilityState === "visible";
  } catch {
    return true;
  }
}

export const SessionEventsFeed: FC<{ threadId?: string }> = ({ threadId: _threadId }) => {
  const [events, setEvents] = useState<SessionEvent[]>([]);
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const fresh = await listEvents(0, 40);
      if (cancelled) return;
      // Only surface events the user hasn't seen in the transcript yet.
      const incoming = fresh
        .filter((e) => !e.readAt && !seenRef.current.has(e.id))
        .slice(-6);
      if (incoming.length > 0) {
        for (const e of incoming) seenRef.current.add(e.id);
        setEvents((prev) => [...prev, ...incoming].slice(-8));
        if (isVisible()) {
          void markEventsRead(incoming.map((e) => e.id));
        }
      }
    };
    void load();
    const t = setInterval(load, POLL_MS);
    const onVis = () => {
      if (isVisible() && events.length > 0) void markEventsRead(events.map((e) => e.id));
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (events.length === 0) return null;

  return (
    <div className="mx-auto flex w-full max-w-(--thread-max-width) flex-col gap-1.5 px-1 pb-2">
      <AnimatePresence initial={false}>
        {events.map((e) => {
          const meta = KIND_META[e.kind] ?? KIND_META.background_result;
          const Icon = meta.icon;
          return (
            <motion.div
              key={e.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="flex items-center gap-2.5 rounded-[var(--openbot-radius-md)] border border-[var(--qube-border)] bg-[var(--qube-surface)]/60 px-3 py-2"
            >
              <span
                className="flex size-5 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: "color-mix(in srgb, " + meta.tint + " 14%, transparent)" }}
              >
                <Icon className="size-3" style={{ color: meta.tint }} />
              </span>
              <span className="min-w-0 flex-1 text-xs leading-snug text-foreground">
                <span className="font-medium">{e.title}</span>
                {e.detail ? <span className="text-muted-foreground"> — {e.detail}</span> : null}
              </span>
              <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground/70">
                {meta.label}
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
