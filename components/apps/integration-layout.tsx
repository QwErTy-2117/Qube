"use client";

/**
 * IntegrationLayout — React port of OpenBot's settings integration shell
 * (packages/ui/src/features/settings/IntegrationLayout.tsx): the page header
 * with logo tile + status pill, the wizard dialog with stepper, and the
 * danger zone used by the GitHub / Telegram / WhatsApp panels.
 */

import { useState, type FC, type ReactNode } from "react";
import { TriangleAlertIcon, Link2OffIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type IntegrationStatus = "idle" | "connecting" | "connected" | "attention";

export const STATUS_TINT: Record<IntegrationStatus, string> = {
  idle: "var(--qube-text-muted)",
  connecting: "var(--openbot-warning)",
  connected: "var(--qube-success)",
  attention: "var(--openbot-warning)",
};

export const StatusPill: FC<{ status: IntegrationStatus; label: string }> = ({ status, label }) => (
  <span
    className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
    style={{
      background: `color-mix(in srgb, ${STATUS_TINT[status]} 14%, transparent)`,
      color: STATUS_TINT[status],
    }}
  >
    <span className="size-1.5 rounded-full" style={{ background: STATUS_TINT[status] }} />
    {label}
  </span>
);

export const IntegrationTile: FC<{ brandColor?: string; children: ReactNode; size?: number }> = ({
  brandColor,
  children,
  size = 44,
}) => (
  <div
    className="flex shrink-0 items-center justify-center rounded-xl border"
    style={{
      width: size,
      height: size,
      borderColor: "var(--openbot-border)",
      background: brandColor ? `color-mix(in srgb, ${brandColor} 12%, transparent)` : "var(--openbot-bg-surface)",
      color: brandColor ?? "var(--qube-text)",
    }}
  >
    {children}
  </div>
);

export const IntegrationPage: FC<{
  logo: ReactNode;
  name: string;
  status: IntegrationStatus;
  statusLabel: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  alert?: ReactNode;
  danger?: ReactNode;
  children?: ReactNode;
}> = ({ logo, name, status, statusLabel, subtitle, actions, alert, danger, children }) => (
  <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 overflow-y-auto pb-10">
    <div
      className="rounded-[var(--openbot-radius-card)] border p-4"
      style={{ borderColor: "var(--openbot-border)", background: "var(--openbot-bg-surface)" }}
    >
      <div className="flex items-start gap-3">
        {logo}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--qube-text)]">{name}</h2>
            <StatusPill status={status} label={statusLabel} />
          </div>
          {subtitle && <p className="mt-1 text-xs leading-relaxed text-[var(--qube-text-muted)]">{subtitle}</p>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      {alert}
    </div>

    {children}

    {danger}
  </div>
);

export const SettingsSection: FC<{
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}> = ({ title, description, actions, children }) => (
  <section>
    <div className="mb-2 flex items-center justify-between gap-2">
      <div>
        <h3 className="text-sm font-semibold text-[var(--qube-text)]">{title}</h3>
        {description && <p className="mt-0.5 text-[11px] text-[var(--qube-text-muted)]">{description}</p>}
      </div>
      {actions}
    </div>
    {children}
  </section>
);

export const DangerZone: FC<{
  title: string;
  description: string;
  action: string;
  busy?: boolean;
  onAction: () => void;
}> = ({ title, description, action, busy, onAction }) => (
  <div
    className="rounded-[var(--openbot-radius-card)] border p-4"
    style={{
      borderColor: "color-mix(in srgb, var(--qube-danger) 35%, transparent)",
      background: "color-mix(in srgb, var(--qube-danger) 6%, transparent)",
    }}
  >
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-[var(--qube-text)]">{title}</p>
        <p className="mt-0.5 text-[11px] text-[var(--qube-text-muted)]">{description}</p>
      </div>
      <button
        onClick={onAction}
        disabled={busy}
        className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold text-[var(--qube-danger)] transition hover:bg-[color-mix(in_srgb,var(--qube-danger)_12%,transparent)] disabled:opacity-50"
        style={{ borderColor: "color-mix(in srgb, var(--qube-danger) 40%, transparent)" }}
      >
        {action}
      </button>
    </div>
  </div>
);

export const Stepper: FC<{ steps: string[]; current: number }> = ({ steps, current }) => (
  <div className="flex items-center gap-1.5">
    {steps.map((step, index) => (
      <span key={step} className="flex items-center gap-1.5">
        <span
          className="size-1.5 rounded-full"
          style={{
            background: index < current ? "var(--qube-success)" : index === current ? "var(--qube-accent)" : "var(--qube-text-muted)",
            opacity: index > current ? 0.4 : 1,
          }}
        />
        <span className="text-[10px] text-[var(--qube-text-muted)]">{step}</span>
        {index < steps.length - 1 && <span className="h-px w-4" style={{ background: "var(--openbot-border)" }} />}
      </span>
    ))}
  </div>
);

export const WizardDialog: FC<{
  open: boolean;
  onClose: () => void;
  logo: ReactNode;
  title: string;
  description?: ReactNode;
  stepper?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  dismissible?: boolean;
}> = ({ open, onClose, logo, title, description, stepper, footer, children, dismissible = true }) => {
  const [showConfirm, setShowConfirm] = useState(false);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => {
        if (dismissible) {
          if (showConfirm) setShowConfirm(false);
          else onClose();
        }
      }}
    >
      <div
        className="w-full max-w-md rounded-[var(--openbot-radius-card)] border bg-[var(--openbot-bg-surface)] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.35)]"
        style={{ borderColor: "var(--openbot-border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-3">
          {logo}
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-[var(--qube-text)]">{title}</h3>
            {description && <p className="mt-0.5 text-xs leading-relaxed text-[var(--qube-text-muted)]">{description}</p>}
          </div>
          {dismissible && (
            <button
              onClick={() => (showConfirm ? onClose() : setShowConfirm(true))}
              className="flex size-6 items-center justify-center rounded-md text-[var(--qube-text-muted)] transition hover:bg-[var(--qube-control-hover)] hover:text-[var(--qube-text)]"
              aria-label="Close"
            >
              ×
            </button>
          )}
        </div>
        {stepper && <div className="mb-3">{stepper}</div>}
        {children && <div className="mb-3">{children}</div>}
        {footer && <div className="flex items-center justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export const AttentionAlert: FC<{ title: string; description: string; action?: ReactNode }> = ({
  title,
  description,
  action,
}) => (
  <div
    className="mt-3 flex items-start gap-2 rounded-lg border p-3"
    style={{
      borderColor: "color-mix(in srgb, var(--openbot-warning) 35%, transparent)",
      background: "color-mix(in srgb, var(--openbot-warning) 8%, transparent)",
    }}
    role="alert"
  >
    <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" style={{ color: "var(--openbot-warning)" }} />
    <div className="min-w-0 flex-1">
      <p className="text-xs font-semibold text-[var(--qube-text)]">{title}</p>
      <p className="mt-0.5 text-[11px] text-[var(--qube-text-muted)]">{description}</p>
    </div>
    {action}
  </div>
);

export const DisconnectEffects: FC<{ effects: { tone: "danger" | "neutral" | "success"; text: string }[] }> = ({
  effects,
}) => (
  <ul className="flex flex-col gap-1.5">
    {effects.map((effect) => (
      <li key={effect.text} className="flex items-center gap-2 text-xs text-[var(--qube-text-muted)]">
        <span
          className="flex size-5 items-center justify-center rounded-full"
          style={{
            background:
              effect.tone === "danger"
                ? "color-mix(in srgb, var(--qube-danger) 15%, transparent)"
                : effect.tone === "success"
                  ? "color-mix(in srgb, var(--qube-success) 15%, transparent)"
                  : "var(--qube-control-hover)",
            color:
              effect.tone === "danger"
                ? "var(--qube-danger)"
                : effect.tone === "success"
                  ? "var(--qube-success)"
                  : "var(--qube-text-muted)",
          }}
        >
          <Link2OffIcon className={cn("size-2.5")} />
        </span>
        {effect.text}
      </li>
    ))}
  </ul>
);
