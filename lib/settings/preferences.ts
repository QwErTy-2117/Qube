"use client";

/**
 * Settings that live on this computer only.
 *
 * Everything here is a small, typed record with a parser: localStorage is user
 * input as far as this app is concerned, so a malformed value must fall back to
 * defaults instead of breaking the page that reads it.
 */

export type NotificationLevel = "all" | "needs-me" | "nothing";
export type NotificationCategory = "message" | "question" | "permission";

export interface NotificationPreferences {
  enabled: boolean;
  /** Include a line of the actual message in the notification. */
  preview: boolean;
  levels: Record<NotificationCategory, NotificationLevel>;
}

export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = ["message", "question", "permission"];

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
  preview: true,
  levels: { message: "all", question: "all", permission: "all" },
};

const LEVELS: readonly NotificationLevel[] = ["all", "needs-me", "nothing"];

function level(value: unknown, fallback: NotificationLevel): NotificationLevel {
  return typeof value === "string" && (LEVELS as readonly string[]).includes(value)
    ? (value as NotificationLevel)
    : fallback;
}

export function parseNotificationPreferences(raw: unknown): NotificationPreferences {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const levels = (source.levels && typeof source.levels === "object" ? source.levels : {}) as Record<string, unknown>;
  return {
    enabled: typeof source.enabled === "boolean" ? source.enabled : DEFAULT_NOTIFICATION_PREFERENCES.enabled,
    preview: typeof source.preview === "boolean" ? source.preview : DEFAULT_NOTIFICATION_PREFERENCES.preview,
    levels: {
      message: level(levels.message, DEFAULT_NOTIFICATION_PREFERENCES.levels.message),
      question: level(levels.question, DEFAULT_NOTIFICATION_PREFERENCES.levels.question),
      permission: level(levels.permission, DEFAULT_NOTIFICATION_PREFERENCES.levels.permission),
    },
  };
}

/**
 * Whether a category should raise an OS notification.
 *
 * `needs-me` means the user is required before anything can continue, so it
 * keeps questions and permission requests and drops ordinary messages.
 */
export function shouldNotify(
  preferences: NotificationPreferences,
  category: NotificationCategory,
): boolean {
  if (!preferences.enabled) return false;
  const setting = preferences.levels[category];
  if (setting === "nothing") return false;
  if (setting === "all") return true;
  return category !== "message";
}

export interface VoicePreferences {
  /** Read each completed reply out loud. */
  speakReplies: boolean;
  /** Playback rate, 0.5–2. */
  rate: number;
  /** A specific system voice, or null for the platform default. */
  voice: string | null;
}

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  speakReplies: false,
  rate: 1,
  voice: null,
};

export function parseVoicePreferences(raw: unknown): VoicePreferences {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rate = typeof source.rate === "number" && Number.isFinite(source.rate) ? source.rate : 1;
  return {
    speakReplies: source.speakReplies === true,
    rate: Math.min(2, Math.max(0.5, rate)),
    voice: typeof source.voice === "string" && source.voice ? source.voice : null,
  };
}

export type ThemeChoice = "light" | "dark" | "system";
export type SendShortcut = "enter" | "modifier-enter";

export interface GeneralPreferences {
  theme: ThemeChoice;
  sendShortcut: SendShortcut;
  reducedMotion: boolean;
}

export const DEFAULT_GENERAL_PREFERENCES: GeneralPreferences = {
  theme: "system",
  sendShortcut: "enter",
  reducedMotion: false,
};

export function parseGeneralPreferences(raw: unknown): GeneralPreferences {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const theme = source.theme === "light" || source.theme === "dark" || source.theme === "system" ? source.theme : "system";
  return {
    theme,
    sendShortcut: source.sendShortcut === "modifier-enter" ? "modifier-enter" : "enter",
    reducedMotion: source.reducedMotion === true,
  };
}

/** Read one record, or its defaults when nothing valid is stored. */
export function readPreference<T>(key: string, parse: (raw: unknown) => T, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return parse(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function writePreference(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export const PREFERENCE_KEYS = {
  notifications: "qube-notifications",
  voice: "qube-voice",
  general: "qube-general",
} as const;
