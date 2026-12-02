"use client";

/**
 * WhatsApp integration — adapted from OpenBot's WhatsAppIntegrationPanel
 * (link-device checklist + connection overview + disconnect flow).
 *
 * OpenBot pairs WhatsApp through a WhatsApp-Web bridge in its desktop
 * process. Qube's local server records the pairing attempt and renders the
 * honest bridge-unavailable state when the bridge isn't configured, so the
 * page never fakes a connection.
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

type WhatsAppState = "disconnected" | "linking" | "connected" | "bridge_unavailable";

interface WhatsAppIntegration {
  state: WhatsAppState;
  number?: string;
  lastError?: string | null;
}

const STATUS: Record<WhatsAppState, { status: IntegrationStatus; label: string }> = {
  disconnected: { status: "idle", label: "Not connected" },
  linking: { status: "connecting", label: "Linking…" },
  connected: { status: "connected", label: "Connected" },
  bridge_unavailable: { status: "attention", label: "Bridge not configured" },
};

export const WhatsAppPanel: FC = () => {
  const [integration, setIntegration] = useState<WhatsAppIntegration | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp");
      if (!res.ok) return;
      const body = await res.json();
      setIntegration(body.integration);
    } catch {}
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startLink = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link" }),
      });
      const body = await res.json();
      setIntegration(body.integration);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await fetch("/api/whatsapp", { method: "DELETE" });
      setConfirmDisconnect(false);
      void load();
    } finally {
      setBusy(false);
    }
  };

  const state = integration?.state ?? "disconnected";
  const meta = STATUS[state];

  return (
    <>
      <IntegrationPage
        logo={
          <IntegrationTile brandColor="#25D366">
            {renderConnectorIcon("whatsapp", 26) ?? <span className="text-xl font-bold">W</span>}
          </IntegrationTile>
        }
        name="WhatsApp"
        status={meta.status}
        statusLabel={meta.label}
        subtitle="Link Qube as a WhatsApp device so it can send briefings, alerts and replies to your chats."
        actions={
          state === "disconnected" || state === "bridge_unavailable" ? (
            <button
              onClick={() => setLinkOpen(true)}
              className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Link device
            </button>
          ) : undefined
        }
        alert={
          state === "bridge_unavailable" ? (
            <AttentionAlert
              title="WhatsApp bridge not configured"
              description={
                integration?.lastError ||
                "Pairing needs the WhatsApp bridge service. Install and configure it, then try linking again."
              }
            />
          ) : undefined
        }
        danger={
          state !== "disconnected" ? (
            <DangerZone
              title="Disconnect WhatsApp"
              description="Qube stops receiving and sending messages on WhatsApp."
              action="Disconnect"
              busy={busy}
              onAction={() => setConfirmDisconnect(true)}
            />
          ) : undefined
        }
      >
        {state === "connected" && (
          <div
            className="flex items-center gap-3 rounded-[var(--openbot-radius-card)] border p-3"
            style={{ borderColor: "var(--openbot-border)", background: "var(--openbot-bg-surface)" }}
          >
            <IntegrationTile brandColor="#25D366" size={36}>
              {renderConnectorIcon("whatsapp", 18) ?? <span className="text-sm font-bold">W</span>}
            </IntegrationTile>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--qube-text)]">{integration?.number ?? "Linked number"}</p>
              <p className="text-[11px] text-[var(--qube-text-muted)]">Linked as a companion device</p>
            </div>
          </div>
        )}
      </IntegrationPage>

      <WizardDialog
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        logo={
          <IntegrationTile brandColor="#25D366">
            {renderConnectorIcon("whatsapp", 22) ?? <span className="text-lg font-bold">W</span>}
          </IntegrationTile>
        }
        title="Link WhatsApp"
        footer={
          <>
            <button
              onClick={() => setLinkOpen(false)}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--qube-text-muted)] transition hover:text-[var(--qube-text)]"
            >
              Cancel
            </button>
            <button
              onClick={startLink}
              disabled={busy}
              className="rounded-full bg-[var(--qube-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? "Linking…" : "Start linking"}
            </button>
          </>
        }
      >
        <ol className="flex flex-col gap-2">
          {[
            "Open WhatsApp on your phone and go to Linked devices",
            "Qube pairs the same way WhatsApp Web does — as a companion device",
            "Pick which chats Qube may read and reply in once linked",
          ].map((step, index) => (
            <li key={index} className="flex items-center gap-2.5 text-xs text-[var(--qube-text-muted)]">
              <span
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                style={{ background: "color-mix(in srgb, #25D366 15%, transparent)", color: "#25D366" }}
              >
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </WizardDialog>

      <WizardDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        logo={
          <IntegrationTile brandColor="#25D366">
            {renderConnectorIcon("whatsapp", 22) ?? <span className="text-lg font-bold">W</span>}
          </IntegrationTile>
        }
        title="Disconnect WhatsApp?"
        description="The linked device is removed and Qube can no longer reach your chats."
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
            { tone: "danger", text: "WhatsApp messages stop being delivered" },
            { tone: "neutral", text: "Remove the leftover linked device in WhatsApp → Linked devices" },
            { tone: "success", text: "You can link again any time" },
          ]}
        />
      </WizardDialog>
    </>
  );
};
