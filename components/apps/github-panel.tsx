"use client";

/**
 * GitHub integration — React port of OpenBot's GitHubConnectorPanel
 * (packages/ui/src/features/settings/GitHubConnectorPanel.tsx).
 *
 * Device-flow sign-in (copy code → open github.com/login/device) when a
 * client id is configured, personal-access-token sign-in otherwise. Shows
 * the account row, the repositories list with private badges, and OpenBot's
 * disconnect dialog with the effects list.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { motion } from "motion/react";
import { CheckIcon, CopyIcon, ExternalLinkIcon, Loader2Icon, LockIcon, SearchIcon } from "lucide-react";
import { renderConnectorIcon } from "@/lib/connectors/icons";
import {
  AttentionAlert,
  DangerZone,
  DisconnectEffects,
  IntegrationPage,
  IntegrationTile,
  SettingsSection,
  Stepper,
  WizardDialog,
  type IntegrationStatus,
} from "./integration-layout";

type GitHubState = "disconnected" | "pending" | "connected" | "expired";

interface GitHubIntegration {
  state: GitHubState;
  login?: string;
  avatarUrl?: string | null;
  device?: { userCode: string; verificationUri: string; expiresAt: number; intervalMs: number };
  lastError?: string | null;
}

interface ReposPayload {
  total: number;
  repositories: { fullName: string; private: boolean }[];
  error: string | null;
}

const statusFor = (state: GitHubState): { status: IntegrationStatus; label: string } => {
  switch (state) {
    case "connected":
      return { status: "connected", label: "Connected" };
    case "pending":
      return { status: "connecting", label: "Connecting…" };
    case "expired":
      return { status: "attention", label: "Needs attention" };
    default:
      return { status: "idle", label: "Not connected" };
  }
};

export const GitHubPanel: FC = () => {
  const [integration, setIntegration] = useState<GitHubIntegration | null>(null);
  const [clientIdConfigured, setClientIdConfigured] = useState(false);
  const [repos, setRepos] = useState<ReposPayload>({ total: 0, repositories: [], error: null });
  const [busy, setBusy] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [patValue, setPatValue] = useState("");
  const [patError, setPatError] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [copied, setCopied] = useState(false);
  const [repoQuery, setRepoQuery] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async (withRepos = false) => {
    try {
      const res = await fetch(`/api/github${withRepos ? "?include=repos" : ""}`);
      if (!res.ok) return;
      const body = await res.json();
      setIntegration(body.integration);
      setClientIdConfigured(!!body.clientIdConfigured);
      if (withRepos) {
        setRepos({ total: body.total ?? 0, repositories: body.repositories ?? [], error: body.error ?? null });
      }
    } catch {}
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const connected = integration?.state === "connected";
  const pending = integration?.state === "pending";

  // Poll the device flow while pending.
  useEffect(() => {
    if (!pending) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/github", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "poll" }),
        });
        if (!res.ok) return;
        const body = await res.json();
        setIntegration(body.integration);
        if (body.integration?.state === "connected") void load(true);
      } catch {}
    }, integration?.device?.intervalMs ?? 5000);
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [pending, integration?.device?.intervalMs, load]);

  const startDeviceFlow = async () => {
    setBusy(true);
    setPatError(null);
    try {
      const res = await fetch("/api/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "device-flow" }),
      });
      const body = await res.json();
      if (!res.ok) {
        setPatError(body.error || "Could not start sign-in.");
        return;
      }
      setIntegration(body.integration);
      setConnectOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const connectPat = async () => {
    setBusy(true);
    setPatError(null);
    try {
      const res = await fetch("/api/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: patValue }),
      });
      const body = await res.json();
      if (!res.ok) {
        setPatError(body.error || "Could not connect.");
        return;
      }
      setIntegration(body.integration);
      setConnectOpen(false);
      setPatValue("");
      void load(true);
    } finally {
      setBusy(false);
    }
  };

  const cancelConnecting = async () => {
    await fetch("/api/github", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    }).catch(() => {});
    void load();
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await fetch("/api/github", { method: "DELETE" });
      setConfirmDisconnect(false);
      setConnectOpen(false);
      setRepos({ total: 0, repositories: [], error: null });
      void load();
    } finally {
      setBusy(false);
    }
  };

  const openVerification = integration?.device?.verificationUri;
  const openVerificationAndCopy = async () => {
    if (integration?.device?.userCode) {
      try {
        await navigator.clipboard.writeText(integration.device.userCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      } catch {}
    }
    if (openVerification) window.open(openVerification, "_blank", "noopener");
  };

  const filteredRepos = useMemo(() => {
    const needle = repoQuery.trim().toLowerCase();
    return needle
      ? repos.repositories.filter((r) => r.fullName.toLowerCase().includes(needle))
      : repos.repositories;
  }, [repos.repositories, repoQuery]);

  const header = statusFor(integration?.state ?? "disconnected");

  return (
    <>
      <IntegrationPage
        logo={
          <IntegrationTile brandColor="currentColor">
            {renderConnectorIcon("github", 26) ?? <span className="text-xl font-bold">G</span>}
          </IntegrationTile>
        }
        name="GitHub"
        status={header.status}
        statusLabel={header.label}
        subtitle="Give Qube access to your repositories — it can read code, open issues and draft pull requests as part of its work."
        actions={
          integration?.state === "disconnected" ? (
            clientIdConfigured ? (
              <button
                onClick={startDeviceFlow}
                disabled={busy}
                className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
              >
                {busy ? "Connecting…" : "Connect"}
              </button>
            ) : (
              <button
                onClick={() => setConnectOpen(true)}
                className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                Connect
              </button>
            )
          ) : undefined
        }
        alert={
          integration?.state === "expired" ? (
            <AttentionAlert
              title="Connection expired"
              description={integration.lastError || "Sign in again to restore access."}
              action={
                clientIdConfigured ? (
                  <button
                    onClick={startDeviceFlow}
                    disabled={busy}
                    className="shrink-0 rounded-full border border-[var(--openbot-border)] px-3 py-1.5 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)]"
                  >
                    Reconnect
                  </button>
                ) : (
                  <button
                    onClick={() => setConnectOpen(true)}
                    className="shrink-0 rounded-full border border-[var(--openbot-border)] px-3 py-1.5 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)]"
                  >
                    Reconnect
                  </button>
                )
              }
            />
          ) : undefined
        }
        danger={
          connected || integration?.state === "expired" ? (
            <DangerZone
              title="Disconnect GitHub"
              description="Qube loses access to your repositories and can no longer work with GitHub."
              action="Disconnect"
              busy={busy}
              onAction={() => setConfirmDisconnect(true)}
            />
          ) : undefined
        }
      >
        {connected && (
          <SettingsSection title="Account">
            <div
              className="flex items-center gap-3 rounded-[var(--openbot-radius-card)] border p-3"
              style={{ borderColor: "var(--openbot-border)", background: "var(--openbot-bg-surface)" }}
            >
              {integration?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={integration.avatarUrl} alt="" className="size-8 rounded-full" />
              ) : (
                <div className="flex size-8 items-center justify-center rounded-full bg-[var(--qube-control-hover)] text-xs font-semibold">
                  {(integration?.login ?? "?").slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="text-sm font-medium text-[var(--qube-text)]">@{integration?.login}</span>
            </div>
          </SettingsSection>
        )}

        {connected && (
          <SettingsSection
            title="Repositories"
            description="Repos Qube can see. Use the GitHub button to change access at any time."
            actions={
              <a
                href="https://github.com/settings/installations"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-full border border-[var(--openbot-border)] px-3 py-1.5 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)]"
              >
                <ExternalLinkIcon className="size-3.5" />
                Choose repositories
              </a>
            }
          >
            <div
              className="rounded-[var(--openbot-radius-card)] border p-3"
              style={{ borderColor: "var(--openbot-border)", background: "var(--openbot-bg-surface)" }}
            >
              {repos.error ? (
                <p className="text-xs" style={{ color: "var(--qube-danger)" }} role="alert">
                  {repos.error}
                </p>
              ) : repos.total === 0 ? (
                <p className="text-xs text-[var(--qube-text-muted)]">No repositories accessible yet.</p>
              ) : (
                <>
                  <div className="relative mb-2">
                    <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--qube-text-muted)]/60" />
                    <input
                      type="search"
                      value={repoQuery}
                      onChange={(e) => setRepoQuery(e.target.value)}
                      placeholder={`Filter ${repos.total} repositories…`}
                      className="h-8 w-full rounded-lg border border-[var(--openbot-border)] bg-transparent pl-8 pr-3 text-xs text-[var(--qube-text)] outline-none transition focus:border-[var(--openbot-border-strong)]"
                    />
                  </div>
                  {filteredRepos.length === 0 ? (
                    <p className="text-xs text-[var(--qube-text-muted)]">No repositories match “{repoQuery.trim()}”.</p>
                  ) : (
                    <ul className="max-h-56 overflow-y-auto">
                      <motion.ul />
                      {filteredRepos.map((repo) => {
                        const slash = repo.fullName.indexOf("/");
                        return (
                          <li
                            key={repo.fullName}
                            className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1.5 transition hover:bg-[var(--qube-control-hover)]"
                          >
                            <span className="min-w-0 truncate text-xs text-[var(--qube-text)]">
                              <span className="text-[var(--qube-text-muted)]">
                                {repo.fullName.slice(0, slash + 1)}
                              </span>
                              {repo.fullName.slice(slash + 1)}
                            </span>
                            {repo.private && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--openbot-border)] px-1.5 py-0.5 text-[10px] text-[var(--qube-text-muted)]">
                                <LockIcon className="size-2.5" />
                                Private
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </div>
          </SettingsSection>
        )}
      </IntegrationPage>

      {/* Connect wizard */}
      <WizardDialog
        open={connectOpen}
        onClose={() => {
          if (pending) void cancelConnecting();
          setConnectOpen(false);
        }}
        dismissible={!pending}
        logo={
          <IntegrationTile brandColor="currentColor">
            {renderConnectorIcon("github", 22) ?? <span className="text-lg font-bold">G</span>}
          </IntegrationTile>
        }
        title={
          pending
            ? "Waiting for GitHub…"
            : connected
              ? `Connected as @${integration?.login ?? ""}`
              : clientIdConfigured
                ? "Sign in to GitHub"
                : "Connect with a token"
        }
        description={
          pending
            ? "Enter the code below on github.com/login/device."
            : connected
              ? `${repos.total} repositories accessible.`
              : clientIdConfigured
                ? "Approve Qube in the browser to finish connecting."
                : "Paste a GitHub personal access token with repo and read:user scopes."
        }
        stepper={<Stepper steps={["Sign in", "Connected"]} current={connected ? 1 : 0} />}
        footer={
          pending ? (
            <>
              <button
                onClick={() => void cancelConnecting()}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--qube-text-muted)] transition hover:text-[var(--qube-text)]"
              >
                Cancel
              </button>
              <button
                onClick={openVerificationAndCopy}
                className="flex items-center gap-1.5 rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                {copied ? "Copied" : "Copy code & open GitHub"}
                <ExternalLinkIcon className="size-3.5" />
              </button>
            </>
          ) : connected ? (
            <button
              onClick={() => setConnectOpen(false)}
              className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Done
            </button>
          ) : null
        }
      >
        {pending && integration?.device && (
          <div className="flex flex-col items-center gap-3">
            <div className="flex gap-1">
              {integration.device.userCode.split("").map((char, index) => (
                <span
                  key={index}
                  className="flex size-7 items-center justify-center rounded-md border font-mono text-sm font-semibold"
                  style={{
                    borderColor: "var(--openbot-border-strong)",
                    background: "var(--openbot-bg-canvas, var(--qube-canvas))",
                    color: "var(--qube-text)",
                    marginLeft: char === "-" ? 2 : 0,
                  }}
                >
                  {char}
                </span>
              ))}
            </div>
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--qube-text-muted)]">
              <Loader2Icon className="size-3 animate-spin" />
              Waiting for authorization…
            </p>
          </div>
        )}

        {!pending && !connected && (
          <div className="flex flex-col gap-2.5">
            {patError && (
              <p className="text-xs" style={{ color: "var(--qube-danger)" }} role="alert">
                {patError}
              </p>
            )}
            <input
              type="password"
              value={patValue}
              onChange={(e) => setPatValue(e.target.value)}
              placeholder="ghp_…"
              className="h-9 w-full rounded-lg border border-[var(--openbot-border)] bg-transparent px-3 font-mono text-xs text-[var(--qube-text)] outline-none transition focus:border-[var(--openbot-border-strong)]"
            />
            <div className="flex items-center justify-between gap-2">
              <a
                href="https://github.com/settings/tokens/new?scopes=repo,read:user&description=Qube"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--qube-accent)] hover:underline"
              >
                <ExternalLinkIcon className="size-3" />
                Create a token
              </a>
              <button
                onClick={connectPat}
                disabled={busy || !patValue.trim()}
                className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {busy ? "Connecting…" : "Connect"}
              </button>
            </div>
            {clientIdConfigured && (
              <button
                onClick={startDeviceFlow}
                disabled={busy}
                className="text-[11px] text-[var(--qube-text-muted)] underline-offset-2 transition hover:text-[var(--qube-text)] hover:underline"
              >
                Or sign in with the browser (device code)
              </button>
            )}
          </div>
        )}
      </WizardDialog>

      {/* Disconnect confirm */}
      <WizardDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        logo={
          <IntegrationTile brandColor="currentColor">
            {renderConnectorIcon("github", 22) ?? <span className="text-lg font-bold">G</span>}
          </IntegrationTile>
        }
        title={`Disconnect @${integration?.login ?? "GitHub"}?`}
        description="Qube will immediately lose access to your repositories."
        footer={
          <>
            <button
              onClick={() => setConfirmDisconnect(false)}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--qube-text-muted)] transition hover:text-[var(--qube-text)]"
            >
              Keep connected
            </button>
            <button
              onClick={disconnect}
              disabled={busy}
              className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50"
              style={{ background: "var(--qube-danger)" }}
            >
              Disconnect
            </button>
          </>
        }
      >
        <DisconnectEffects
          effects={[
            { tone: "danger", text: "GitHub tools stop working right away" },
            { tone: "neutral", text: "Revoke Qube on github.com/settings/applications" },
            { tone: "success", text: "Your other apps and files stay untouched" },
          ]}
        />
      </WizardDialog>
    </>
  );
};
