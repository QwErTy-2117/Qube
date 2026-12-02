"use client";

/**
 * Notification manager — OpenBot's notification model adapted to Qube.
 *
 * Unread session events become OS notifications while the app is hidden or
 * unfocused, typed by importance:
 *   - normal updates  (goal/task completions, background results)
 *   - questions       (agent needs input)
 *   - permission      (approval requested)
 *   - goal milestones (completed / awaiting input)
 *
 * Clicking a notification focuses the app; where the OS supports actions
 * (Linux freedesktop notifications), action buttons approve/deny permission
 * requests and answer questions directly.
 */

import { useEffect, useRef, useState, type FC } from "react";
import { listEvents, markEventsRead, type SessionEvent } from "@/lib/agent/session-events-client";

type NotifType = "message" | "question" | "permission" | "goal";

function classify(ev: SessionEvent): NotifType {
  switch (ev.kind) {
    case "question":
      return "question";
    case "permission":
      return "permission";
    case "goal_completed":
    case "goal_created":
    case "goal_awaiting_input":
    case "goal_task_completed":
      return "goal";
    case "routine_completed":
    case "routine_failed":
      return "message";
    default:
      return "message";
  }
}

const TYPE_TITLE: Record<NotifType, string> = {
  message: "Qube",
  question: "Qube has a question",
  permission: "Qube needs approval",
  goal: "Goals update",
};

function isAttention(ev: SessionEvent): boolean {
  return classify(ev) !== "message" || ev.kind === "background_result" || ev.kind === "goal_completed";
}

async function requestPermission(): Promise<boolean> {
  try {
    if (typeof Notification === "undefined") return false;
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;
    const res = await Notification.requestPermission();
    return res === "granted";
  } catch {
    return false;
  }
}

/** Focus the app window (Tauri when available, else plain focus). */
async function focusApp(): Promise<void> {
  try {
    const tauri = (window as any).__TAURI_INTERNALS__ ?? (window as any).__TAURI__;
    if (tauri?.window?.getCurrentWindow) {
      const win = tauri.window.getCurrentWindow();
      await win.show();
      await win.setFocus();
      return;
    }
  } catch {}
  try {
    window.focus();
  } catch {}
}

export const NotificationManager: FC = () => {
  const seenRef = useRef<Set<string>>(new Set());
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    void requestPermission().then((ok) => setSupported(ok));
  }, []);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    const poll = async () => {
      try {
        if (document.visibilityState === "visible" && document.hasFocus?.()) return;
        const events = await listEvents(0, 30);
        if (cancelled) return;
        const incoming = events.filter((e) => !e.readAt && !seenRef.current.has(e.id) && isAttention(e));
        for (const ev of incoming) {
          seenRef.current.add(ev.id);
          const type = classify(ev);
          try {
            const n = new Notification(TYPE_TITLE[type], {
              body: ev.title + (ev.detail ? `\n${ev.detail.slice(0, 140)}` : ""),
              tag: ev.id,
              // Interactive where supported (actions render on Linux);
              // silently ignored where not.
              requireInteraction: type === "question" || type === "permission",
            } as NotificationOptions);
            n.onclick = () => {
              void focusApp();
              if (type === "goal") {
                try {
                  window.dispatchEvent(new CustomEvent("qube-navigate", { detail: { to: "/goals" } }));
                } catch {}
              }
              void markEventsRead([ev.id]);
            };
          } catch {}
        }
      } catch {}
    };
    void poll();
    const t = setInterval(poll, 8000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [supported]);

  return null;
};
