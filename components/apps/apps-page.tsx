"use client";

/**
 * Apps marketplace — OpenBot-style marketplace with dedicated subpages for
 * the first-party integrations (Telegram, WhatsApp, GitHub). Everything else
 * is the Composio catalog below.
 */

import { useCallback, useEffect, useState, type FC } from "react";
import { motion } from "motion/react";
import { ArrowLeftIcon } from "lucide-react";
import { ConnectorsTab } from "@/components/shared/connectors-tab";
import { renderConnectorIcon } from "@/lib/connectors/icons";
import { GitHubPanel } from "./github-panel";
import { TelegramPanel } from "./telegram-panel";
import { WhatsAppPanel } from "./whatsapp-panel";
import type { IntegrationStatus } from "./integration-layout";

type FirstPartyId = "telegram" | "whatsapp" | "github";

const FIRST_PARTY: { id: FirstPartyId; name: string; blurb: string; brandColor: string }[] = [
  {
    id: "telegram",
    name: "Telegram",
    blurb: "Run errands from your messenger",
    brandColor: "#229ED9",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    blurb: "Qube as a linked device",
    brandColor: "#25D366",
  },
  {
    id: "github",
    name: "GitHub",
    blurb: "Repos, issues and pull requests",
    brandColor: "currentColor",
  },
];

const statusFor = (id: FirstPartyId, integrations: Record<string, boolean>): IntegrationStatus =>
  integrations[id] ? "connected" : "idle";

export const AppsPage: FC = () => {
  const [detail, setDetail] = useState<FirstPartyId | null>(null);
  const [integrations, setIntegrations] = useState<Record<string, boolean>>({});

  const loadStatuses = useCallback(async () => {
    try {
      const [gh, tg, wa] = await Promise.all([
        fetch("/api/github").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/telegram").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/whatsapp").then((r) => (r.ok ? r.json() : null)),
      ]);
      setIntegrations({
        github: gh?.integration?.state === "connected",
        telegram: !!tg?.integration?.connected,
        whatsapp: wa?.integration?.state === "connected",
      });
    } catch {}
  }, []);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  if (detail) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[var(--qube-canvas)]">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-6 pt-4">
          <button
            onClick={() => {
              setDetail(null);
              void loadStatuses();
            }}
            className="mb-3 flex w-fit items-center gap-1.5 rounded-full border border-[var(--openbot-border)] px-3 py-1.5 text-xs font-medium text-[var(--qube-text)] transition hover:border-[var(--openbot-border-strong)]"
          >
            <ArrowLeftIcon className="size-3.5" />
            All apps
          </button>
          {detail === "github" && <GitHubPanel />}
          {detail === "telegram" && <TelegramPanel />}
          {detail === "whatsapp" && <WhatsAppPanel />}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--qube-canvas)]">
      <div className="px-6 pt-4">
        <h1 className="text-lg font-semibold tracking-tight text-[var(--qube-text)]">Apps</h1>
        <p className="mt-0.5 text-xs text-[var(--qube-text-muted)]">
          Connect the services Qube can use while working for you.
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-8 pt-4">
        {/* First-party featured integrations */}
        <section aria-label="Featured integrations">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--qube-text-muted)]">
            Featured
          </h2>
          <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
            {FIRST_PARTY.map((app) => {
              const status = statusFor(app.id, integrations);
              return (
                <motion.button
                  key={app.id}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setDetail(app.id)}
                  className="flex items-center gap-3 rounded-[var(--openbot-radius-card)] border p-3 text-left transition"
                  style={{
                    borderColor:
                      status === "connected"
                        ? "color-mix(in srgb, var(--qube-success) 40%, transparent)"
                        : "var(--openbot-border)",
                    background: "var(--openbot-bg-surface)",
                  }}
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl border"
                    style={{
                      borderColor: "var(--openbot-border)",
                      background: `color-mix(in srgb, ${app.brandColor === "currentColor" ? "var(--qube-text)" : app.brandColor} 12%, transparent)`,
                      color: app.brandColor,
                    }}
                  >
                    {renderConnectorIcon(app.id, 22) ?? <span className="text-base font-bold">{app.name[0]}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-[var(--qube-text)]">{app.name}</span>
                      {status === "connected" && (
                        <span
                          className="inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                          style={{
                            background: "color-mix(in srgb, var(--qube-success) 15%, transparent)",
                            color: "var(--qube-success)",
                          }}
                        >
                          Connected
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[var(--qube-text-muted)]">
                      {app.blurb}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Composio catalog */}
        <section aria-label="All apps">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--qube-text-muted)]">
            All apps
          </h2>
          <ConnectorsTab />
        </section>
      </div>
    </div>
  );
};
