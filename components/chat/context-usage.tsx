"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuiState } from "@assistant-ui/react";

import { cn } from "@/lib/utils";

interface UsageSummary {
  contextWindow: number;
  usedTokens: number;
  remainingTokens: number;
  totalTokens: number;
  costUsd: number | null;
}

function compact(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens < 1_000) return String(Math.round(tokens));
  if (tokens < 1_000_000) return `${Math.round(tokens / 100) / 10}k`;
  return `${Math.round(tokens / 100_000) / 10}M`;
}

/**
 * The context meter that sits just above the composer.
 *
 * It is a plain chip, not a floating island: how much of the model's window this
 * conversation is using, with a thin bar. There is no "start a new chat" action
 * — Qube has one continuous session — so the only thing here is the reading.
 */
export function ContextUsage({ className }: { className?: string }) {
  const threadId = useAuiState((s) => ((s as any)?.threadListItem?.remoteId || "") as string);
  const model = useAuiState(() => {
    try {
      return (globalThis.localStorage?.getItem("qube-default-model") || "") as string;
    } catch {
      return "";
    }
  });
  const started = useAuiState((s) => s.thread.messages.length > 0);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!threadId) return;
    try {
      const params = new URLSearchParams({ threadId });
      if (model) params.set("model", model);
      const res = await fetch(`/api/usage?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as UsageSummary;
      setUsage(data);
    } catch {
      // A missing reading is not an error the user needs to see.
    }
  }, [model, threadId]);

  useEffect(() => {
    if (!started || !threadId) return;
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [load, started, threadId]);

  if (!started || !usage || usage.contextWindow <= 0) return null;

  const share = Math.min(1, Math.max(0, usage.usedTokens / usage.contextWindow));
  const percent = Math.round(share * 100);

  return (
    <div className={cn("relative flex justify-center", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Context: ${percent}% used`}
        className="group inline-flex h-6 items-center gap-2 rounded-full px-2 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
      >
        <span className="relative block h-1 w-16 overflow-hidden rounded-full bg-foreground/10">
          <span
            className={cn(
              "absolute inset-y-0 left-0 rounded-full transition-[width] duration-500",
              percent >= 85 ? "bg-destructive/70" : percent >= 60 ? "bg-amber-500/70" : "bg-foreground/35",
            )}
            style={{ width: `${Math.max(2, percent)}%` }}
          />
        </span>
        <span className="tabular-nums">
          {compact(usage.usedTokens)} / {compact(usage.contextWindow)}
        </span>
      </button>

      {open ? (
        <div className="absolute bottom-8 left-1/2 z-30 w-[220px] -translate-x-1/2 rounded-xl border border-border bg-popover p-3 text-[12px] shadow-lg">
          <p className="mb-2 font-medium text-popover-foreground">{percent}% of the context window</p>
          <dl className="flex flex-col gap-1 text-muted-foreground">
            <div className="flex justify-between gap-2">
              <dt>In use</dt>
              <dd className="tabular-nums text-foreground">{compact(usage.usedTokens)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>Remaining</dt>
              <dd className="tabular-nums text-foreground">{compact(usage.remainingTokens)}</dd>
            </div>
            {usage.costUsd !== null ? (
              <div className="flex justify-between gap-2">
                <dt>This session</dt>
                <dd className="tabular-nums text-foreground">${usage.costUsd.toFixed(2)}</dd>
              </div>
            ) : null}
          </dl>
          <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
            Older turns are summarised automatically as the window fills.
          </p>
        </div>
      ) : null}
    </div>
  );
}
