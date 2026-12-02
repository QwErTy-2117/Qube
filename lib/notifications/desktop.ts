"use client";

import { shouldNotify, type NotificationCategory, type NotificationPreferences } from "@/lib/settings/preferences";

/**
 * OS notifications through Tauri.
 *
 * Desktop notification actions are a real capability on Linux (D-Bus actions),
 * Windows and macOS, not a mobile-only nicety: a permission request arrives
 * with Allow, Deny and Open, and answers the request without bringing the whole
 * app forward. Everything degrades to a plain notification when the platform or
 * the plugin cannot do more.
 */

interface PluginModule {
  isPermissionGranted?: () => Promise<boolean>;
  requestPermission?: () => Promise<string>;
  sendNotification?: (options: Record<string, unknown>) => void;
  registerActionTypes?: (types: Array<{ id: string; actions: Array<{ id: string; title: string; input?: boolean }> }>) => Promise<void>;
  onAction?: (cb: (event: { actionId: string; notification?: { id?: number } }) => void) => Promise<unknown>;
}

let plugin: PluginModule | null = null;
let ready: Promise<boolean> | null = null;
let nextId = 1;
const requestByNotification = new Map<number, { requestId: string; kind: "permission" }>();

async function loadPlugin(): Promise<PluginModule | null> {
  try {
    // Web builds have no Tauri runtime; the import resolves but every call
    // throws, so gate on the runtime first.
    const core = await import("@tauri-apps/api/core");
    if (!core.isTauri()) return null;
    return (await import("@tauri-apps/plugin-notification")) as unknown as PluginModule;
  } catch {
    return null;
  }
}

async function register(): Promise<boolean> {
  plugin = await loadPlugin();
  if (!plugin) return false;
  try {
    const granted = (await plugin.isPermissionGranted?.()) ?? false;
    if (!granted) await plugin.requestPermission?.();
  } catch {}
  try {
    await plugin.registerActionTypes?.([
      { id: "qube-message", actions: [{ id: "open", title: "Open" }] },
      { id: "qube-question", actions: [{ id: "open", title: "Open" }] },
      {
        id: "qube-permission",
        actions: [
          { id: "allow", title: "Allow" },
          { id: "deny", title: "Deny" },
          { id: "open", title: "Open" },
        ],
      },
    ]);
  } catch {}
  try {
    await plugin.onAction?.((event) => {
      const entry = event.notification?.id ? requestByNotification.get(event.notification.id) : undefined;
      if (event.actionId === "open" || !entry) {
        focusApp();
        return;
      }
      if (entry.kind === "permission") {
        void fetch("/api/permission/respond", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId: entry.requestId, approved: event.actionId === "allow" }),
        }).catch(() => {});
        if (event.notification?.id) requestByNotification.delete(event.notification.id);
      }
    });
  } catch {}
  return true;
}

function focusApp(): void {
  void (async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const win = getCurrentWindow();
      await win.show();
      await win.unminimize();
      await win.setFocus();
    } catch {}
  })();
}

export async function ensureNotifications(): Promise<boolean> {
  ready ??= register();
  return ready;
}

export interface NotifyInput {
  category: NotificationCategory;
  title: string;
  body: string;
  /** Attach the pending permission/answer request so an action can resolve it. */
  request?: { kind: "permission"; requestId: string };
}

/**
 * Show a notification when the user's preferences allow it. Never throws: a
 * failed notification must not interrupt the turn that raised it.
 */
export async function notify(input: NotifyInput, preferences: NotificationPreferences): Promise<void> {
  if (!shouldNotify(preferences, input.category)) return;
  const available = await ensureNotifications();
  if (!available || !plugin?.sendNotification) return;

  const id = nextId++;
  const actionTypeId =
    input.category === "permission" ? "qube-permission" : input.category === "question" ? "qube-question" : "qube-message";

  if (input.request?.kind === "permission") requestByNotification.set(id, input.request);

  try {
    plugin.sendNotification({
      id,
      title: input.title,
      body: preferences.preview ? input.body : "Qube needs you",
      actionTypeId,
      group: "qube",
    });
  } catch {}
}

/** Used by the settings page's "Send a test" button. */
export async function notifyTest(preferences: NotificationPreferences): Promise<boolean> {
  const available = await ensureNotifications();
  if (!available || !plugin?.sendNotification) return false;
  try {
    plugin.sendNotification({
      title: "Qube",
      body: "Notifications are working. This is what a finished result looks like.",
      actionTypeId: "qube-message",
    });
    return true;
  } catch {
    return false;
  }
}
