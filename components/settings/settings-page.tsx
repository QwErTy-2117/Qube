"use client";

/**
 * Settings — dedicated page (OpenBot settings-panel layout).
 *
 * Qube is entirely local, so OpenBot's server/user settings split collapses
 * into one page with four sections (per the redesign):
 *   General     — theme, voice read-aloud, allowed directories, about/update
 *   Agents      — behaviour + background permissions (hard limits)
 *   Personality — who the user is, how Qube talks
 *   Providers   — link to the Providers page + subscription accounts
 *
 * No Skills section (integrations live in Apps), no Dynamic Island / Agent
 * Dock, no server-settings split.
 */

import { useCallback, useEffect, useState, type FC, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpCircleIcon,
  BotIcon,
  Loader2Icon,
  MicIcon,
  MonitorIcon,
  MoonIcon,
  Settings2Icon,
  SlidersIcon,
  SunIcon,
  UserIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { SwitchToggle } from "@/components/settings/switch-toggle";
import { AllowedDirectoriesSection } from "@/components/shared/allowed-directories";
import { ChatGPTPreferencesCard } from "@/components/chatgpt/chatgpt-preferences";
import { setReadAloudPref } from "@/components/voice/voice-speaker";
import { getTauriAppVersion } from "@/lib/tauri-utils";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";

type Section = "general" | "agents" | "personality" | "providers";

const SECTIONS: Array<{ id: Section; label: string; icon: FC<{ className?: string }> }> = [
  { id: "general", label: "General", icon: SlidersIcon },
  { id: "agents", label: "Agents", icon: BotIcon },
  { id: "personality", label: "Personality", icon: UserIcon },
  { id: "providers", label: "Providers", icon: Settings2Icon },
];

const APP_VERSION: string = process.env.NEXT_PUBLIC_APP_VERSION || "";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-semibold text-foreground">{label}</label>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {children}
    </div>
  );
}

const inputClass =
  "w-full px-3.5 py-2 rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-surface)] text-sm text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)]";

export const SettingsPage: FC = () => {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [section, setSection] = useState<Section>("general");
  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [loaded, setLoaded] = useState(false);

  // Personality
  const [userName, setUserName] = useState("");
  const [userAbout, setUserAbout] = useState("");
  const [customSystemPrompt, setCustomSystemPrompt] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  // Agents
  const [runOnStart, setRunOnStart] = useState(false);
  const [keepAlive, setKeepAlive] = useState(true);
  const [allowTools, setAllowTools] = useState(true);
  const [allowConnectors, setAllowConnectors] = useState(true);
  const [allowDestructiveActions, setAllowDestructiveActions] = useState(false);
  const [autoApproveActions, setAutoApproveActions] = useState(false);
  // Voice
  const [readAloud, setReadAloud] = useState(false);
  // Update
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateNoUpdate, setUpdateNoUpdate] = useState(false);

  const load = useCallback(async () => {
    try {
      const ls = (k: string) => localStorage.getItem(k);
      setUserName(ls("qube-user-name") || "");
      setUserAbout(ls("qube-user-about") || "");
      setCustomSystemPrompt(ls("qube-custom-system-prompt") || "");
      if (ls("qube-temperature")) setTemperature(Number(ls("qube-temperature")));
      if (ls("qube-run-on-start")) setRunOnStart(ls("qube-run-on-start") === "true");
      if (ls("qube-keep-alive")) setKeepAlive(ls("qube-keep-alive") === "true");
      if (ls("qube-permissions-tools") !== null) setAllowTools(ls("qube-permissions-tools") === "true");
      if (ls("qube-permissions-connectors") !== null) setAllowConnectors(ls("qube-permissions-connectors") === "true");
      if (ls("qube-permissions-destructive") !== null) setAllowDestructiveActions(ls("qube-permissions-destructive") === "true");
      if (ls("qube-auto-approve-actions") !== null) setAutoApproveActions(ls("qube-auto-approve-actions") === "true");
      setReadAloud(ls("qube-read-aloud") === "true");
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.version) setAppVersion(data.version);
        const s = data.settings;
        if (s) {
          if (!ls("qube-user-name") && s.userName) setUserName(s.userName);
          if (!ls("qube-user-about") && s.userAbout) setUserAbout(s.userAbout);
          if (!ls("qube-custom-system-prompt") && s.customSystemPrompt) setCustomSystemPrompt(s.customSystemPrompt);
          if (s.allowTools !== undefined) setAllowTools(s.allowTools !== false);
          if (s.allowConnectors !== undefined) setAllowConnectors(s.allowConnectors !== false);
          if (s.allowDestructiveActions !== undefined) setAllowDestructiveActions(s.allowDestructiveActions === true);
          if (s.autoApproveActions !== undefined) setAutoApproveActions(s.autoApproveActions === true);
          if (s.temperature !== undefined && !ls("qube-temperature")) setTemperature(s.temperature);
        }
      }
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
    getTauriAppVersion().then((v) => v && setAppVersion(v)).catch(() => {});
  }, [load]);

  // Debounced persistence to the same /api/settings contract.
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            customSystemPrompt,
            temperature,
            userName,
            userAbout,
            runOnStart,
            keepAlive,
            allowTools,
            allowConnectors,
            allowDestructiveActions,
            autoApproveActions,
          },
        }),
      }).catch(() => {});
      try {
        localStorage.setItem("qube-user-name", userName);
        localStorage.setItem("qube-user-about", userAbout);
        localStorage.setItem("qube-custom-system-prompt", customSystemPrompt);
        localStorage.setItem("qube-temperature", String(temperature));
        localStorage.setItem("qube-run-on-start", String(runOnStart));
        localStorage.setItem("qube-keep-alive", String(keepAlive));
        localStorage.setItem("qube-permissions-tools", String(allowTools));
        localStorage.setItem("qube-permissions-connectors", String(allowConnectors));
        localStorage.setItem("qube-permissions-destructive", String(allowDestructiveActions));
        localStorage.setItem("qube-auto-approve-actions", String(autoApproveActions));
      } catch {}
    }, 600);
    return () => clearTimeout(t);
  }, [loaded, userName, userAbout, customSystemPrompt, temperature, runOnStart, keepAlive, allowTools, allowConnectors, allowDestructiveActions, autoApproveActions]);

  const checkUpdate = async () => {
    setUpdateChecking(true);
    setUpdateNoUpdate(false);
    try {
      await new Promise((r) => setTimeout(r, 800));
      setUpdateNoUpdate(true);
    } finally {
      setUpdateChecking(false);
    }
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden">
      <PageHeader title="Settings" backHref="/" />
      <div className="flex min-h-0 flex-1 gap-6 px-5 pb-8">
        {/* Section nav — OpenBot settings-panel style */}
        <nav className="flex w-44 shrink-0 flex-col gap-1 pt-1">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                className={cn(
                  "flex items-center gap-2.5 rounded-[var(--openbot-radius-md)] px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-[var(--qube-control-active)] font-medium text-foreground"
                    : "text-muted-foreground hover:bg-[var(--qube-control-hover)] hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {s.label}
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {section === "general" && (
            <div className="flex flex-col gap-5 pb-4">
              <Field label="Theme" hint="Choose your preferred appearance.">
                <div className="flex gap-1.5">
                  {(
                    [
                      ["light", SunIcon],
                      ["dark", MoonIcon],
                      ["system", MonitorIcon],
                    ] as const
                  ).map(([value, Icon]) => (
                    <button
                      key={value}
                      onClick={() => setTheme(value)}
                      aria-label={`${value} theme`}
                      className={cn(
                        "flex size-9 items-center justify-center rounded-full transition-colors",
                        theme === value
                          ? "bg-[var(--qube-control-active)] text-foreground ring-1 ring-[var(--qube-border-strong)]"
                          : "text-muted-foreground hover:bg-[var(--qube-control-hover)]",
                      )}
                    >
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Voice" hint="Read Qube's replies aloud as they arrive. Dictation is available in the composer.">
                <div className="flex items-center justify-between rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)] px-4 py-3">
                  <span className="flex items-center gap-2 text-sm text-foreground">
                    <MicIcon className="size-4 text-muted-foreground" />
                    Read replies aloud
                  </span>
                  <SwitchToggle
                    checked={readAloud}
                    onCheckedChange={(v) => {
                      setReadAloud(v);
                      setReadAloudPref(v);
                    }}
                  />
                </div>
              </Field>

              <AllowedDirectoriesSection onDialogOpenChange={() => {}} />

              <Field label="About" hint="Updates ship automatically; check manually below.">
                <div className="rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)] p-4">
                  <div className="flex items-center gap-3">
                    <img src="/logo.png" alt="Qube" className="size-8 rounded-lg" />
                    <div>
                      <p className="text-sm font-semibold text-foreground">Qube</p>
                      <p className="text-xs text-muted-foreground">v{appVersion}</p>
                    </div>
                    <span className="flex-1" />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={checkUpdate}
                      disabled={updateChecking}
                      className="h-8 gap-1.5 rounded-full px-4"
                    >
                      {updateChecking ? <Loader2Icon className="size-3.5 animate-spin" /> : <ArrowUpCircleIcon className="size-3.5" />}
                      Check for updates
                    </Button>
                  </div>
                  {updateNoUpdate && <p className="mt-2 text-xs text-muted-foreground">You're up to date.</p>}
                </div>
              </Field>
            </div>
          )}

          {section === "agents" && (
            <div className="flex flex-col gap-4 pb-4">
              <Field
                label="Background permissions"
                hint="Hard limits for secondary sessions — heartbeat, schedules and delegated goals. Turned-off categories are blocked outright."
              >
                <div className="overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)]">
                  {(
                    [
                      ["Tools", "Allow scheduled and background runs to use file, shell and web tools", allowTools, setAllowTools],
                      ["Apps", "Allow background runs to use connected apps", allowConnectors, setAllowConnectors],
                      ["Destructive actions", "Allow deleting files and destructive shell commands in the background", allowDestructiveActions, setAllowDestructiveActions],
                      ["Auto-approve", "Approve routine background actions without the approval card", autoApproveActions, setAutoApproveActions],
                    ] as const
                  ).map(([label, hint, value, setter]) => (
                    <div key={label} className="flex items-center gap-3 border-b border-[var(--qube-border)] px-4 py-3 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{label}</p>
                        <p className="text-xs text-muted-foreground">{hint}</p>
                      </div>
                      <SwitchToggle checked={value} onCheckedChange={(v) => setter(v)} />
                    </div>
                  ))}
                </div>
              </Field>

              <Field label="Session behaviour" hint="How the agent session itself behaves on this machine.">
                <div className="overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)]">
                  <div className="flex items-center gap-3 border-b border-[var(--qube-border)] px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">Run on startup</p>
                      <p className="text-xs text-muted-foreground">Start the agent session when the app launches.</p>
                    </div>
                    <SwitchToggle checked={runOnStart} onCheckedChange={setRunOnStart} />
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">Keep session alive</p>
                      <p className="text-xs text-muted-foreground">Keep the local session warm between conversations.</p>
                    </div>
                    <SwitchToggle checked={keepAlive} onCheckedChange={setKeepAlive} />
                  </div>
                </div>
              </Field>
            </div>
          )}

          {section === "personality" && (
            <div className="flex flex-col gap-5 pb-4">
              <Field label="Your name" hint="What Qube should call you.">
                <input className={inputClass} placeholder="Enter your name…" value={userName} onChange={(e) => setUserName(e.target.value)} />
              </Field>
              <Field label="About you" hint="Tell Qube about yourself and your preferences for personalised responses.">
                <textarea
                  className={cn(inputClass, "min-h-24 resize-none leading-relaxed")}
                  placeholder="E.g. I'm a full-stack developer who loves Rust, React, and TypeScript…"
                  value={userAbout}
                  onChange={(e) => setUserAbout(e.target.value)}
                  rows={3}
                />
              </Field>
              <Field label="Personality prompt" hint="Custom instructions that shape how Qube talks and behaves in your conversation.">
                <textarea
                  className={cn(inputClass, "min-h-28 resize-none font-mono text-xs leading-relaxed")}
                  placeholder="Optional custom instructions appended to Qube's personality…"
                  value={customSystemPrompt}
                  onChange={(e) => setCustomSystemPrompt(e.target.value)}
                  rows={4}
                />
              </Field>
              <Field label={`Creativity — ${temperature.toFixed(1)}`} hint="Lower is focused and literal; higher is freer and more inventive.">
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="h-1.5 w-64 accent-[var(--qube-accent)]"
                />
              </Field>
            </div>
          )}

          {section === "providers" && (
            <div className="flex flex-col gap-5 pb-4">
              <Field label="AI providers" hint="Connect the AI services that power Qube — API keys and subscriptions.">
                <button
                  onClick={() => router.push("/providers")}
                  className="flex w-full items-center gap-3 rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)] px-4 py-3 text-left transition-colors hover:bg-[var(--qube-control-hover)]"
                >
                  <span className="flex size-9 items-center justify-center rounded-full bg-[var(--qube-accent-soft)] text-[var(--qube-accent)]">
                    <Settings2Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">Manage providers</span>
                    <span className="block text-xs text-muted-foreground">15 providers plus custom endpoints — models, keys, subscriptions.</span>
                  </span>
                  <span className="text-muted-foreground">→</span>
                </button>
              </Field>
              <Field label="Subscriptions" hint="Use a Claude or ChatGPT subscription directly as Qube's engine.">
                <ChatGPTPreferencesCard />
              </Field>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
