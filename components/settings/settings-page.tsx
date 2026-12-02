"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ArrowUpRightIcon, CheckIcon } from "lucide-react";

import { PageFrame } from "@/components/pages/page-frame";
import {
  DEFAULT_GENERAL_PREFERENCES,
  DEFAULT_NOTIFICATION_PREFERENCES,
  DEFAULT_VOICE_PREFERENCES,
  NOTIFICATION_CATEGORIES,
  PREFERENCE_KEYS,
  parseGeneralPreferences,
  parseNotificationPreferences,
  parseVoicePreferences,
  readPreference,
  writePreference,
  type GeneralPreferences,
  type NotificationCategory,
  type NotificationLevel,
  type NotificationPreferences,
  type VoicePreferences,
} from "@/lib/settings/preferences";
import { notifyTest } from "@/lib/notifications/desktop";
import { AllowedDirectoriesSection } from "@/components/shared/allowed-directories";
import { TermsPrivacyContent } from "@/components/shared/terms-content";
import { ChatGPTPreferencesCard } from "@/components/chatgpt/chatgpt-preferences";
import { isTauriRuntime, clearClientStorageForHardReset, finalizeTauriHardReset, relaunchTauriApp } from "@/lib/system/client-reset";
import { syncTauriAutostart } from "@/lib/tauri-utils";
import { checkForUpdates } from "@/lib/updater";
import { McpSection } from "./mcp-section";
import { Loader2Icon, TriangleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Section = "general" | "notifications" | "voice" | "keyboard" | "agents" | "providers" | "advanced";

const SECTIONS: Array<{ id: Section; label: string; description: string }> = [
  { id: "general", label: "General", description: "Appearance, motion and how messages send" },
  { id: "notifications", label: "Notifications", description: "What may reach you outside the app" },
  { id: "voice", label: "Voice", description: "Speak replies and dictate messages" },
  { id: "keyboard", label: "Keyboard", description: "The shortcuts Qube answers to" },
  { id: "agents", label: "Agents", description: "Who Qube is talking to, and how" },
  { id: "providers", label: "Providers", description: "The accounts behind the models" },
  { id: "advanced", label: "Advanced", description: "Data, reset and the remaining controls" },
];

const LEVELS: Array<{ id: NotificationLevel; label: string; hint: string }> = [
  { id: "all", label: "Everything", hint: "Every time it happens" },
  { id: "needs-me", label: "When I'm needed", hint: "Only questions and approvals" },
  { id: "nothing", label: "Nothing", hint: "Stay silent" },
];

export function SettingsPage() {
  const [section, setSection] = useState<Section>("general");
  const active = SECTIONS.find((entry) => entry.id === section) ?? SECTIONS[0];

  return (
    <PageFrame title="Settings" description="Everything stays on this computer.">
      <div className="flex gap-6">
        <nav aria-label="Settings sections" className="w-[178px] shrink-0">
          <ul className="flex flex-col gap-0.5">
            {SECTIONS.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => setSection(entry.id)}
                  aria-current={section === entry.id ? "page" : undefined}
                  className={cn(
                    "w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors",
                    section === entry.id
                      ? "bg-foreground/8 font-medium text-foreground"
                      : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
                  )}
                >
                  {entry.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 flex-1">
          <p className="mb-3 text-[12px] text-muted-foreground">{active.description}</p>
          {section === "general" ? <GeneralSection /> : null}
          {section === "notifications" ? <NotificationsSection /> : null}
          {section === "voice" ? <VoiceSection /> : null}
          {section === "keyboard" ? <KeyboardSection /> : null}
          {section === "agents" ? <AgentsSection /> : null}
          {section === "providers" ? <ProvidersSection /> : null}
          {section === "advanced" ? <AdvancedSection /> : null}
        </div>
      </div>
    </PageFrame>
  );
}

/* ------------------------------------------------------------------ */

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="mb-3 rounded-xl border border-border/70 p-4">
      <h3 className="text-[13px] font-medium">{title}</h3>
      {description ? <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{description}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-foreground" : "bg-foreground/20",
      )}
    >
      <span
        className={cn(
          "inline-block size-3.5 rounded-full bg-background transition-transform",
          checked ? "translate-x-[19px]" : "translate-x-[3px]",
        )}
      />
    </button>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <p className="text-[13px] leading-snug">{label}</p>
        {hint ? <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function GeneralSection() {
  const { theme, setTheme } = useTheme();
  const [preferences, setPreferences] = useState<GeneralPreferences>(DEFAULT_GENERAL_PREFERENCES);

  useEffect(() => {
    setPreferences(readPreference(PREFERENCE_KEYS.general, parseGeneralPreferences, DEFAULT_GENERAL_PREFERENCES));
  }, []);

  const update = useCallback((next: Partial<GeneralPreferences>) => {
    setPreferences((current) => {
      const merged = { ...current, ...next };
      writePreference(PREFERENCE_KEYS.general, merged);
      if (next.reducedMotion !== undefined) {
        try {
          document.documentElement.dataset.motion = next.reducedMotion ? "reduce" : "";
        } catch {}
      }
      return merged;
    });
  }, []);

  return (
    <>
      <Card title="Appearance" description="Qube follows the system unless you choose otherwise.">
        <div className="flex items-center gap-1.5">
          {(["light", "dark", "system"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => {
                setTheme(choice);
                update({ theme: choice });
              }}
              aria-pressed={theme === choice}
              className={cn(
                "h-7 rounded-lg border px-2.5 text-[12.5px] capitalize transition-colors",
                theme === choice
                  ? "border-foreground/25 bg-foreground/8 font-medium"
                  : "border-border text-muted-foreground hover:bg-foreground/5",
              )}
            >
              {choice}
            </button>
          ))}
        </div>
      </Card>

      <Card title="Motion">
        <Row label="Reduce motion" hint="Turns off the mascot and bubble animations.">
          <Toggle
            checked={preferences.reducedMotion}
            onChange={(value) => update({ reducedMotion: value })}
            label="Reduce motion"
          />
        </Row>
      </Card>

      <Card title="Sending">
        <Row label="Send with Enter" hint="Off means Enter adds a line and ⌘/Ctrl+Enter sends.">
          <Toggle
            checked={preferences.sendShortcut === "enter"}
            onChange={(value) => {
              update({ sendShortcut: value ? "enter" : "modifier-enter" });
              try {
                localStorage.setItem("qube-send-shortcut", value ? "enter" : "modifier-enter");
              } catch {}
            }}
            label="Send with Enter"
          />
        </Row>
      </Card>
    </>
  );
}

function NotificationsSection() {
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [tested, setTested] = useState<"idle" | "ok" | "failed">("idle");

  useEffect(() => {
    setPreferences(
      readPreference(PREFERENCE_KEYS.notifications, parseNotificationPreferences, DEFAULT_NOTIFICATION_PREFERENCES),
    );
  }, []);

  const update = useCallback((next: Partial<NotificationPreferences>) => {
    setPreferences((current) => {
      const merged = parseNotificationPreferences({ ...current, ...next, levels: { ...current.levels, ...(next.levels || {}) } });
      writePreference(PREFERENCE_KEYS.notifications, merged);
      window.dispatchEvent(new Event("qube-notifications-changed"));
      return merged;
    });
  }, []);

  return (
    <>
      <Card title="Desktop notifications" description="Shown when Qube is not the window in front of you.">
        <Row label="Allow notifications">
          <Toggle checked={preferences.enabled} onChange={(value) => update({ enabled: value })} label="Allow notifications" />
        </Row>
        <Row label="Include the message" hint="Off shows only that Qube has something for you.">
          <Toggle
            checked={preferences.preview}
            onChange={(value) => update({ preview: value })}
            label="Include the message"
          />
        </Row>
        <button
          type="button"
          onClick={async () => {
            const ok = await notifyTest(preferences);
            setTested(ok ? "ok" : "failed");
          }}
          className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] transition-colors hover:bg-foreground/6"
        >
          {tested === "ok" ? <CheckIcon className="size-3.5 text-emerald-600" /> : null}
          Send a test
        </button>
        {tested === "failed" ? (
          <p className="mt-2 text-[12px] text-muted-foreground">
            The system did not accept the notification. Check the app's notification permission in your OS settings.
          </p>
        ) : null}
      </Card>

      <Card title="By category" description="Choose what is worth interrupting you for.">
        <div className="flex flex-col gap-3">
          {NOTIFICATION_CATEGORIES.map((category) => (
            <div key={category}>
              <p className="mb-1 text-[12.5px] capitalize">{CATEGORY_LABEL[category]}</p>
              <div className="flex flex-wrap gap-1.5">
                {LEVELS.map((levelChoice) => {
                  const active = preferences.levels[category] === levelChoice.id;
                  return (
                    <button
                      key={levelChoice.id}
                      type="button"
                      title={levelChoice.hint}
                      onClick={() => update({ levels: { [category]: levelChoice.id } as unknown as Record<NotificationCategory, NotificationLevel> })}
                      aria-pressed={active}
                      className={cn(
                        "h-7 rounded-lg border px-2.5 text-[12px] transition-colors",
                        active
                          ? "border-foreground/25 bg-foreground/8 font-medium"
                          : "border-border text-muted-foreground hover:bg-foreground/5",
                      )}
                    >
                      {levelChoice.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11.5px] leading-snug text-muted-foreground">
          Permission notifications carry Allow and Deny where the system supports actions, so you can answer without
          opening Qube.
        </p>
      </Card>
    </>
  );
}

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  message: "A finished reply",
  question: "A question",
  permission: "An approval",
};

function VoiceSection() {
  const [preferences, setPreferences] = useState<VoicePreferences>(DEFAULT_VOICE_PREFERENCES);
  const [voices, setVoices] = useState<Array<{ name: string; lang: string }>>([]);

  useEffect(() => {
    setPreferences(readPreference(PREFERENCE_KEYS.voice, parseVoicePreferences, DEFAULT_VOICE_PREFERENCES));
    const load = () => {
      try {
        const list = window.speechSynthesis?.getVoices?.() ?? [];
        setVoices(list.map((voice) => ({ name: voice.name, lang: voice.lang })));
      } catch {}
    };
    load();
    try {
      window.speechSynthesis?.addEventListener("voiceschanged", load);
    } catch {}
    return () => {
      try {
        window.speechSynthesis?.removeEventListener("voiceschanged", load);
      } catch {}
    };
  }, []);

  const update = useCallback((next: Partial<VoicePreferences>) => {
    setPreferences((current) => {
      const merged = parseVoicePreferences({ ...current, ...next });
      writePreference(PREFERENCE_KEYS.voice, merged);
      window.dispatchEvent(new Event("qube-voice-changed"));
      return merged;
    });
  }, []);

  const sorted = useMemo(() => voices.slice().sort((a, b) => a.name.localeCompare(b.name)), [voices]);

  return (
    <>
      <Card title="Speaking replies" description="The reply is read out loud. Nothing is attached to the message.">
        <Row label="Read replies out loud">
          <Toggle
            checked={preferences.speakReplies}
            onChange={(value) => update({ speakReplies: value })}
            label="Read replies out loud"
          />
        </Row>
        <Row label="Speed">
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.1}
            value={preferences.rate}
            onChange={(event) => update({ rate: Number(event.target.value) })}
            aria-label="Speech speed"
            className="w-40 accent-foreground"
          />
        </Row>
        <Row label="Voice" hint={sorted.length === 0 ? "The system offers no voices here." : undefined}>
          <select
            value={preferences.voice ?? ""}
            onChange={(event) => update({ voice: event.target.value || null })}
            aria-label="Voice"
            className="h-8 max-w-[220px] rounded-lg border border-border bg-background px-2 text-[12.5px] outline-none"
          >
            <option value="">System default</option>
            {sorted.map((voice) => (
              <option key={voice.name} value={voice.name}>
                {voice.name} ({voice.lang})
              </option>
            ))}
          </select>
        </Row>
      </Card>

      <Card title="Dictating messages" description="The microphone in the composer turns speech into text.">
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          Dictation uses the system speech recognition. What it hears goes into the composer where you can correct it
          before sending — Qube never sends a half-heard sentence on its own.
        </p>
      </Card>
    </>
  );
}

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: "Enter", action: "Send the message" },
  { keys: "⇧ Enter", action: "Add a line" },
  { keys: "⌘ / Ctrl K", action: "Search the conversation" },
  { keys: "Esc", action: "Stop the current run" },
  { keys: "⌘ / Ctrl ,", action: "Open settings" },
];

function KeyboardSection() {
  return (
    <Card title="Shortcuts" description="The same everywhere in the app.">
      <ul className="flex flex-col divide-y divide-border/60">
        {SHORTCUTS.map((shortcut) => (
          <li key={shortcut.keys} className="flex items-center justify-between gap-4 py-1.5">
            <span className="text-[13px]">{shortcut.action}</span>
            <kbd className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
              {shortcut.keys}
            </kbd>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AgentsSection() {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [instructions, setInstructions] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      setName(localStorage.getItem("qube-user-name") || "");
      setAbout(localStorage.getItem("qube-user-about") || "");
      setInstructions(localStorage.getItem("qube-custom-system-prompt") || "");
    } catch {}
  }, []);

  const save = useCallback(() => {
    try {
      localStorage.setItem("qube-user-name", name.trim());
      localStorage.setItem("qube-user-about", about.trim());
      localStorage.setItem("qube-custom-system-prompt", instructions.trim());
      window.dispatchEvent(new Event("qube-profile-changed"));
      setSaved(true);
      setTimeout(() => setSaved(false), 1600);
    } catch {}
  }, [about, instructions, name]);

  return (
    <>
      <Card title="About you" description="Qube uses this instead of asking again.">
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted-foreground">What should it call you?</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-[13px] outline-none focus:border-foreground/30"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted-foreground">Anything it should know</span>
            <textarea
              value={about}
              onChange={(event) => setAbout(event.target.value)}
              rows={3}
              placeholder="Work, timezone, how much detail you like…"
              className="resize-none rounded-lg border border-border bg-background px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-foreground/30"
            />
          </label>
        </div>
      </Card>

      <Card title="Personality" description="Instructions that shape how Qube works with you.">
        <textarea
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
          rows={5}
          placeholder="Be brief. Ask before spending money. Write in British English…"
          className="w-full resize-none rounded-lg border border-border bg-background px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-foreground/30"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={save}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90"
          >
            {saved ? <CheckIcon className="size-3.5" /> : null}
            Save
          </button>
          {saved ? <span className="text-[12px] text-muted-foreground">Saved</span> : null}
        </div>
      </Card>
    </>
  );
}

function ProvidersSection() {
  return (
    <>
      <Card title="Providers" description="Connect the accounts Qube thinks with; each model appears in the chat's picker.">
        <Link
          href="/providers"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] transition-colors hover:bg-foreground/6"
        >
          Open providers
          <ArrowUpRightIcon className="size-3.5" />
        </Link>
      </Card>
      <ChatGPTPreferencesCard />
    </>
  );
}

function AdvancedSection() {
  const [runOnStart, setRunOnStart] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [clearing, setClearing] = useState<"memories" | "sessions" | null>(null);
  const [clearResult, setClearResult] = useState<string | null>(null);
  const [resetArmed, setResetArmed] = useState(false);
  const [updateState, setUpdateState] = useState<"idle" | "checking" | "current" | "available" | "failed">("idle");
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setRunOnStart(localStorage.getItem("qube-run-on-start") === "true");
    } catch {}
  }, []);

  const setAutostart = (value: boolean) => {
    setRunOnStart(value);
    try {
      localStorage.setItem("qube-run-on-start", String(value));
    } catch {}
    void syncTauriAutostart(value).catch(() => {});
  };

  const clear = async (which: "memories" | "sessions") => {
    setClearing(which);
    setClearResult(null);
    try {
      const res = await fetch(`/api/settings/${which}`, { method: "DELETE" });
      setClearResult(res.ok ? (which === "memories" ? "Memories cleared." : "History cleared.") : "That did not finish. Try again.");
    } catch {
      setClearResult("That did not finish. Try again.");
    } finally {
      setClearing(null);
    }
  };

  /**
   * Hard reset: the server erases the data directory first, then the desktop
   * shell clears its own webview data and restarts. The browser build clears
   * its stores and reloads. A failure here is reported in place; nothing is
   * silently left half-erased.
   */
  const checkUpdates = async () => {
    setUpdateState("checking");
    setUpdateVersion(null);
    try {
      const result = await checkForUpdates();
      if (result.available) {
        setUpdateState("available");
        setUpdateVersion(result.info?.version ?? null);
      } else {
        setUpdateState(result.error ? "failed" : "current");
      }
    } catch {
      setUpdateState("failed");
    }
  };

  const hardReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      const res = await fetch("/api/reset", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || "The reset could not finish.");
      await clearClientStorageForHardReset().catch(() => {});
      if (isTauriRuntime()) {
        try {
          if (await finalizeTauriHardReset()) return;
        } catch {}
        try {
          await relaunchTauriApp();
          return;
        } catch {}
      }
      setTimeout(() => location.reload(), 300);
    } catch (e: any) {
      setResetError(e?.message || "The reset could not finish.");
    } finally {
      setResetting(false);
      setResetArmed(false);
    }
  };

  return (
    <>
      <Card title="Startup" description="Only applies to the desktop app.">
        <Row label="Start Qube when I sign in">
          <Toggle checked={runOnStart} onChange={setAutostart} label="Start Qube when I sign in" />
        </Row>
      </Card>

      <Card title="Folders Qube may read" description="Anything outside the workspace needs permission unless it is listed here.">
        <AllowedDirectoriesSection />
      </Card>

      <Card title="Your data">
        <Row label="Long-term memory" hint="Preferences, projects and facts Qube has saved.">
          <button
            type="button"
            onClick={() => void clear("memories")}
            disabled={clearing === "memories"}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] transition-colors hover:bg-foreground/6 disabled:opacity-50"
          >
            {clearing === "memories" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Clear
          </button>
        </Row>
        <Row label="Conversation history" hint="Every message ever exchanged, on this machine.">
          <button
            type="button"
            onClick={() => void clear("sessions")}
            disabled={clearing === "sessions"}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] transition-colors hover:bg-foreground/6 disabled:opacity-50"
          >
            {clearing === "sessions" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Clear
          </button>
        </Row>
        {clearResult ? <p className="mt-2 text-[12px] text-muted-foreground">{clearResult}</p> : null}
      </Card>

      <Card title="Updates" description="Qube checks on its own; this is the manual check.">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void checkUpdates()}
            disabled={updateState === "checking"}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] transition-colors hover:bg-foreground/6 disabled:opacity-50"
          >
            {updateState === "checking" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Check for updates
          </button>
          <span className="text-[12px] text-muted-foreground">
            {updateState === "current"
              ? "Qube is up to date."
              : updateState === "available"
                ? `Version ${updateVersion ?? "new"} is available — install it from the update notice.`
                : updateState === "failed"
                  ? "The check could not reach the update server."
                  : ""}
          </span>
        </div>
      </Card>

      <Card title="MCP servers" description="Extra tool servers Qube can start alongside its own tools.">
        <McpSection />
      </Card>

      <Card title="Legal">
        <button
          type="button"
          onClick={() => setTermsOpen((value) => !value)}
          aria-expanded={termsOpen}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] transition-colors hover:bg-foreground/6"
        >
          {termsOpen ? "Hide" : "Read"} the terms and privacy notice
        </button>
        {termsOpen ? (
          <div className="mt-3 max-h-72 overflow-y-auto rounded-lg border border-border/70 p-3 text-[12px] leading-relaxed text-muted-foreground">
            <TermsPrivacyContent />
          </div>
        ) : null}
      </Card>

      <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <h3 className="flex items-center gap-1.5 text-[13px] font-medium text-destructive">
          <TriangleAlertIcon className="size-3.5" /> Hard reset
        </h3>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          Deletes everything Qube stores on this computer — conversation, memory, goals, schedules, vault, workspace
          files and settings — and starts fresh. It cannot be undone, and it does not revoke access you granted an app.
        </p>
        {resetError ? <p className="mt-2 text-[12px] text-destructive">{resetError}</p> : null}
        <div className="mt-3 flex items-center gap-2">
          {resetArmed ? (
            <>
              <button
                type="button"
                onClick={() => void hardReset()}
                disabled={resetting}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-destructive px-3 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {resetting ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
                Erase everything
              </button>
              <button
                type="button"
                onClick={() => setResetArmed(false)}
                className="h-8 rounded-lg px-3 text-[12.5px] text-muted-foreground transition-colors hover:bg-foreground/6"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setResetArmed(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-destructive/40 px-3 text-[12.5px] text-destructive transition-colors hover:bg-destructive/10"
            >
              Reset Qube
            </button>
          )}
        </div>
      </section>
    </>
  );
}
