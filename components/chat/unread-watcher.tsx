"use client";

import { useEffect, useRef } from "react";
import { useAuiState } from "@assistant-ui/react";

import { useUnreadStore } from "@/lib/shell/unread-store";
import { notify } from "@/lib/notifications/desktop";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  PREFERENCE_KEYS,
  parseNotificationPreferences,
  readPreference,
} from "@/lib/settings/preferences";

/**
 * Marks the conversation unread when an assistant message arrives while the
 * user is elsewhere, and read as soon as the window is focused or the tab is
 * visible again. It also mirrors the state into the window title, so the badge
 * survives minimising the app.
 */
export function UnreadWatcher() {
  const count = useAuiState((s) => s.thread.messages.length);
  const lastRole = useAuiState((s) => s.thread.messages[s.thread.messages.length - 1]?.role);
  const lastAssistantText = useAuiState((s) => {
    const messages = s.thread.messages;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return "";
    return (((last as any).content ?? (last as any).parts ?? []) as any[])
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("\n")
      .trim()
      .slice(0, 200);
  });
  const unread = useUnreadStore((s) => s.unread);
  const markUnread = useUnreadStore((s) => s.markUnread);
  const markRead = useUnreadStore((s) => s.markRead);

  const previous = useRef<{ count: number; role: string | undefined }>({ count: 0, role: undefined });

  useEffect(() => {
    const grew = count > previous.current.count;
    const finished = lastRole === "assistant";
    let away = false;
    try {
      away = document.visibilityState === "hidden" || !document.hasFocus();
    } catch {}
    if (grew && finished && away) {
      markUnread();
      // The user is elsewhere: raise an OS notification, subject to their
      // preferences. The in-app badge already covers the case where they
      // simply have another app focused on the same screen.
      const preferences = readPreference(
        PREFERENCE_KEYS.notifications,
        parseNotificationPreferences,
        DEFAULT_NOTIFICATION_PREFERENCES,
      );
      void notify(
        { category: "message", title: "Qube", body: lastAssistantText || "A reply is ready." },
        preferences,
      ).catch(() => {});
    }
    previous.current = { count, role: lastRole };
  }, [count, lastRole, lastAssistantText, markUnread]);

  useEffect(() => {
    const seen = () => {
      let visible = true;
      try {
        visible = document.visibilityState !== "hidden" && document.hasFocus();
      } catch {}
      if (visible) markRead();
    };
    seen();
    window.addEventListener("focus", seen);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.removeEventListener("focus", seen);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [markRead]);

  useEffect(() => {
    document.title = unread ? "• Qube" : "Qube";
  }, [unread]);

  return null;
}
