"use client";

import { notify } from "@/lib/notifications/desktop";
import {
  PREFERENCE_KEYS,
  DEFAULT_NOTIFICATION_PREFERENCES,
  parseNotificationPreferences,
  readPreference,
  type NotificationCategory,
} from "@/lib/settings/preferences";

/**
 * Notifications for requests that stop the assistant: a question it needs
 * answered, or an action waiting for approval.
 *
 * Two rules keep them from being noise. The same request notifies once, however
 * many times a poller sees it, and nothing is raised while the window is
 * visible — the in-app card is already in front of the user then.
 */

const shown = new Set<string>();

function windowIsWatched(): boolean {
  try {
    return document.visibilityState !== "hidden" && document.hasFocus();
  } catch {
    return true;
  }
}

export function notifyPendingRequest(input: {
  category: Extract<NotificationCategory, "question" | "permission">;
  requestId: string;
  title: string;
  body: string;
}): void {
  if (!input.requestId || shown.has(input.requestId)) return;
  shown.add(input.requestId);
  if (shown.size > 200) {
    // Bounded: request ids never repeat, and keeping them all is a slow leak.
    const oldest = shown.values().next().value;
    if (oldest) shown.delete(oldest);
  }
  if (windowIsWatched()) return;

  const preferences = readPreference(
    PREFERENCE_KEYS.notifications,
    parseNotificationPreferences,
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  void notify(
    {
      category: input.category,
      title: input.title,
      body: input.body,
      ...(input.category === "permission" ? { request: { kind: "permission" as const, requestId: input.requestId } } : {}),
    },
    preferences,
  ).catch(() => {});
}
