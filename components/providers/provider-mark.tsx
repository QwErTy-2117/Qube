"use client";

import { renderLobeIcon } from "@/lib/provider-icons";
import { cn } from "@/lib/utils";

/**
 * A provider's brand mark. Brand logos come from the same maker-logo set the
 * reference uses (LobeHub), which is why a provider's mark is identical
 * wherever it appears: the subscription circle, the connected list and the
 * detail header.
 */
export function ProviderMark({
  icon,
  size = 20,
  className,
}: {
  icon: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      {renderLobeIcon(icon, size)}
    </span>
  );
}

/**
 * The subscription circle: the provider's mark inside a ring that fills with
 * what is left of the plan. The circle is the thing the user clicks to open the
 * provider; the same component becomes the row icon once the account is
 * connected, so the ring and the logo always say the same thing.
 */
export function UsageCircle({
  icon,
  label,
  remainingPercent,
  caption,
  onClick,
  connected,
  size = 64,
  interactive = true,
}: {
  icon: string;
  label: string;
  /** 0–100 remaining, or null when the plan cannot be read. */
  remainingPercent: number | null;
  caption: string;
  onClick?: () => void;
  connected: boolean;
  /** Diameter in pixels. The connected list reuses the same component at 36. */
  size?: number;
  /** False when the surrounding row owns the click. */
  interactive?: boolean;
}) {
  const stroke = size >= 48 ? 3 : 2.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const known = remainingPercent !== null;
  const remaining = known ? Math.min(100, Math.max(0, remainingPercent)) : 0;
  const offset = circumference * (1 - remaining / 100);

  const body = (
    <>
      <span className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-foreground/10"
          />
          {known ? (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className={cn(
                "transition-[stroke-dashoffset,stroke-width] duration-500",
                remaining <= 15 ? "text-destructive/80" : remaining <= 40 ? "text-amber-500/80" : "text-foreground/55",
                "group-hover:[stroke-width:4]",
              )}
            />
          ) : (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeDasharray="3 5"
              className="text-foreground/20"
            />
          )}
        </svg>
        <span
          className="flex items-center justify-center rounded-full bg-background transition-transform duration-200 group-hover:scale-105"
          style={{ width: size - 12, height: size - 12 }}
        >
          <ProviderMark icon={icon} size={Math.round(size * 0.34)} />
        </span>
        {connected ? (
          <span className="absolute bottom-0.5 right-0.5 size-2 rounded-full bg-emerald-500 ring-2 ring-background" />
        ) : null}
      </span>
      {size >= 48 ? (
        <span className="flex flex-col items-center gap-0.5">
          <span className="text-[12.5px] font-medium leading-none">{label}</span>
          <span className="text-[11px] leading-tight text-muted-foreground">{caption}</span>
        </span>
      ) : null}
    </>
  );

  const labelText = `${label} — ${known ? `${Math.round(remaining)}% left` : "usage unavailable"}`;

  if (!interactive) {
    return (
      <span className="group flex shrink-0 flex-col items-center gap-1" aria-label={labelText} title={`${labelText}. ${caption}`}>
        {body}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${labelText}. Open settings.`}
      className="group flex w-[132px] flex-col items-center gap-2 rounded-2xl px-2 py-2 text-center transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {body}
    </button>
  );
}
