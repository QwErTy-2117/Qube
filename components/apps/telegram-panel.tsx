"use client";

/**
 * Telegram integration — adapted from OpenBot's TelegramIntegrationPanel:
 * the connect checklist (BotFather → token → return to Qube), the connection
 * row with the linked bot, and the disconnect dialog. The token is validated
 * against api.telegram.org/bot<token>/getMe.
 */

import { useCallback, useEffect, useState, type FC } from "react";
import { renderConnectorIcon } from "@/lib/connectors/icons";
import {
  AttentionAlert,
  DangerZone,
  DisconnectEffects,
  IntegrationPage,
  IntegrationTile,
  WizardDialog,
  type IntegrationStatus,
} from "./integration-layout";

interface TelegramIntegration {
  connected: boolean;
  botId?: number;
  botUsername?: string;
  botName?: string;
  lastError?: string | null;
}

export const TelegramPanel: FC = () => {
  const [integration, setIntegration] = useState<TelegramIntegration | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/telegram");
      if (!res.ok) return;
      const body = await res.json();
      setIntegration(body.integration);
    } catch {}
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || "Could not connect.");
        return;
      }
      setIntegration(body.integration);
      setConnectOpen(false);
      setToken("");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await fetch("/api/telegram", { method: "DELETE" });
      setConfirmDisconnect(false);
      void load();
    } finally {
      setBusy(false);
    }
  };

  const connected = !!integration?.connected;
  const status: IntegrationStatus = connected ? "connected" : "idle";

  return (
    <>
      <IntegrationPage
        logo={
          <IntegrationTile brandColor="#229ED9">
            {renderConnectorIcon("telegram", 26) ?? <span className="text-xl font-bold">T</span>}
          </IntegrationTile>
        }
        name="Telegram"
        status={status}
        statusLabel={connected ? `Connected as @${integration?.botUsername ?? ""}` : "Not connected"}
        subtitle="Connect a Telegram bot so Qube can run errands for you in chat — briefings, alerts and replies straight from your messenger."
        actions={
          !connected ? (
            <button
              onClick={() => {
                setError(null);
                setConnectOpen(true);
              }}
              className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Connect
            </button>
          ) : undefined
        }
        alert={
          integration?.lastError ? (
            <AttentionAlert title="Connection issue" description={integration.lastError} />
          ) : undefined
        }
        danger={
          connected ? (
            <DangerZone
              title="Disconnect Telegram"
              description="Qube stops listening to and sending messages in your Telegram chats."
              action="Disconnect"
              busy={busy}
              onAction={() => setConfirmDisconnect(true)}
            />
          ) : undefined
        }
      >
        {connected && (
          <div
            className="flex items-center gap-3 rounded-[var(--openbot-radius-card)] border p-3"
            style={{ borderColor: "var(--openbot-border)", background: "var(--openbot-bg-surface)" }}
          >
            <IntegrationTile brandColor="#229ED9" size={36}>
              {renderConnectorIcon("telegram", 18) ?? <span className="text-sm font-bold">T</span>}
            </IntegrationTile>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[var(--qube-text)]">
                {integration?.botName || integration?.botUsername}
              </p>
              <p className="text-[11px] text-[var(--qube-text-muted)]">@{integration?.botUsername}</p>
            </div>
          </div>
        )}
      </IntegrationPage>

      <WizardDialog
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        logo={
          <IntegrationTile brandColor="#229ED9">
            {renderConnectorIcon("telegram", 22) ?? <span className="text-lg font-bold">T</span>}
          </IntegrationTile>
        }
        title="Connect your Telegram bot"
        stepper={undefined}
        footer={
          <>
            <button
              onClick={() => setConnectOpen(false)}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--qube-text-muted)] transition hover:text-[var(--qube-text)]"
            >
              Cancel
            </button>
            <button
              onClick={connect}
              disabled={busy || !token.trim()}
              className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? "Connecting…" : "Connect"}
            </button>
          </>
        }
      >
        <ol className="mb-3 flex flex-col gap-2">
          {[
            { step: "Open @BotFather in Telegram", link: "https://t.me/BotFather" },
            { step: "Send /newbot and follow its prompts" },
            { step: "Copy the bot token it gives you and paste it below" },
          ].map((item, index) => (
            <li key={index} className="flex items-center gap-2.5 text-xs text-[var(--qube-text-muted)]">
              <span
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                style={{ background: "color-mix(in srgb, var(--qube-accent) 15%, transparent)", color: "var(--qube-accent)" }}
              >
                {index + 1}
              </span>
              {item.link ? (
                <a href={item.link} target="_blank" rel="noopener noreferrer" className="text-[var(--qube-text)] underline-offset-2 hover:underline">
                  {item.step}
                </a>
              ) : (
                <span>{item.step}</span>
              )}
            </li>
          ))}
        </ol>
        {error && (
          <p className="mb-2 text-xs" style={{ color: "var(--qube-danger)" }} role="alert">
            {error}
          </p>
        )}
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="123456789:ABCdef…"
          className="h-9 w-full rounded-lg border border-[var(--openbot-border)] bg-transparent px-3 font-mono text-xs text-[var(--qube-text)] outline-none transition focus:border-[var(--openbot-border-strong)]"
        />
      </WizardDialog>

      <WizardDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        logo={
          <IntegrationTile brandColor="#229ED9">
            {renderConnectorIcon("telegram", 22) ?? <span className="text-lg font-bold">T</span>}
          </IntegrationTile>
        }
        title="Disconnect Telegram?"
        description={`@${integration?.botUsername ?? "your bot"} will stop exchanging messages with Qube.`}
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
            { tone: "danger", text: "Telegram messages stop being delivered" },
            { tone: "neutral", text: "The bot stays registered with BotFather" },
            { tone: "success", text: "You can reconnect any time with the same token" },
          ]}
        />
      </WizardDialog>
    </>
  );
};
