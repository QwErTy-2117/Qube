/**
 * Settings contracts: the notification matrix, voice bounds, and theme parsing.
 * These are the values the UI writes and the notification layer reads, so a
 * malformed stored record must never change behaviour by accident.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_GENERAL_PREFERENCES,
  DEFAULT_NOTIFICATION_PREFERENCES,
  DEFAULT_VOICE_PREFERENCES,
  parseGeneralPreferences,
  parseNotificationPreferences,
  parseVoicePreferences,
  shouldNotify,
  type NotificationPreferences,
} from "@/lib/settings/preferences";
import { pageForPathname } from "@/lib/navigation/app-pages";

describe("notification preferences", () => {
  it("falls back to sensible defaults for junk", () => {
    assert.deepEqual(parseNotificationPreferences(null), DEFAULT_NOTIFICATION_PREFERENCES);
    assert.deepEqual(parseNotificationPreferences("nope"), DEFAULT_NOTIFICATION_PREFERENCES);
    assert.deepEqual(parseNotificationPreferences({ levels: { message: "sometimes" } }).levels.message, "all");
  });

  it("keeps a stored choice", () => {
    const parsed = parseNotificationPreferences({
      enabled: false,
      preview: false,
      levels: { message: "nothing", question: "needs-me", permission: "all" },
    });
    assert.equal(parsed.enabled, false);
    assert.equal(parsed.preview, false);
    assert.deepEqual(parsed.levels, { message: "nothing", question: "needs-me", permission: "all" });
  });

  it("never notifies when the master switch is off", () => {
    const off = { ...DEFAULT_NOTIFICATION_PREFERENCES, enabled: false };
    for (const category of ["message", "question", "permission"] as const) {
      assert.equal(shouldNotify(off, category), false, category);
    }
  });

  it("treats needs-me as questions and approvals only", () => {
    const needsMe: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      levels: { message: "needs-me", question: "needs-me", permission: "needs-me" },
    };
    assert.equal(shouldNotify(needsMe, "message"), false);
    assert.equal(shouldNotify(needsMe, "question"), true);
    assert.equal(shouldNotify(needsMe, "permission"), true);
  });

  it("honours nothing per category", () => {
    const quiet: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      levels: { message: "all", question: "nothing", permission: "all" },
    };
    assert.equal(shouldNotify(quiet, "message"), true);
    assert.equal(shouldNotify(quiet, "question"), false);
    assert.equal(shouldNotify(quiet, "permission"), true);
  });
});

describe("voice preferences", () => {
  it("clamps the rate and drops unknown voices", () => {
    assert.equal(parseVoicePreferences({ rate: 9 }).rate, 2);
    assert.equal(parseVoicePreferences({ rate: 0 }).rate, 0.5);
    assert.equal(parseVoicePreferences({ rate: Number.NaN }).rate, 1);
    assert.equal(parseVoicePreferences({ voice: "" }).voice, null);
    assert.equal(parseVoicePreferences({ voice: "Samantha" }).voice, "Samantha");
    assert.equal(parseVoicePreferences(null).speakReplies, false);
  });
});

describe("general preferences", () => {
  it("only accepts a real theme and shortcut", () => {
    assert.deepEqual(parseGeneralPreferences({ theme: "neon" }), DEFAULT_GENERAL_PREFERENCES);
    assert.equal(parseGeneralPreferences({ theme: "dark" }).theme, "dark");
    assert.equal(parseGeneralPreferences({ sendShortcut: "modifier-enter" }).sendShortcut, "modifier-enter");
    assert.equal(parseGeneralPreferences({ reducedMotion: true }).reducedMotion, true);
  });
});

describe("settings route", () => {
  it("is a page like the rest", () => {
    assert.equal(pageForPathname("/settings"), "settings");
    assert.equal(pageForPathname("/settings/voice"), "settings");
  });
});
