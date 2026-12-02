"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangleIcon, InfoIcon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type Tone = "info" | "warning" | "error";

const TONES: Record<Tone, { box: string; icon: string; Icon: typeof InfoIcon }> = {
  info: {
    box: "border-border/70 bg-muted/40 text-foreground",
    icon: "text-muted-foreground",
    Icon: InfoIcon,
  },
  warning: {
    box: "border-amber-500/30 bg-amber-500/8 text-foreground",
    icon: "text-amber-600 dark:text-amber-400",
    Icon: AlertTriangleIcon,
  },
  error: {
    box: "border-destructive/30 bg-destructive/8 text-foreground",
    icon: "text-destructive",
    Icon: AlertTriangleIcon,
  },
};

/**
 * A notice that belongs to the composer rather than the transcript: a missing
 * provider, a blocked send, an expired sign-in. It sits directly above the
 * input, can be dismissed, and never blocks typing.
 */
export function ComposerNotice({
  tone = "info",
  title,
  body,
  action,
  onDismiss,
  className,
}: {
  tone?: Tone;
  title: string;
  body?: string;
  action?: { label: string; href?: string; onClick?: () => void };
  onDismiss?: () => void;
  className?: string;
}) {
  const { box, icon, Icon } = TONES[tone];
  return (
    <div
      role={tone === "info" ? "status" : "alert"}
      className={cn("mb-2 flex w-full items-start gap-2.5 rounded-xl border px-3 py-2", box, className)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug">{title}</p>
        {body ? <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{body}</p> : null}
      </div>
      {action ? (
        action.href ? (
          <Link
            href={action.href}
            className="shrink-0 rounded-md px-2 py-1 text-[12px] font-medium transition-colors hover:bg-foreground/6"
          >
            {action.label}
          </Link>
        ) : (
          <button
            type="button"
            onClick={action.onClick}
            className="shrink-0 rounded-md px-2 py-1 text-[12px] font-medium transition-colors hover:bg-foreground/6"
          >
            {action.label}
          </button>
        )
      ) : null}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
        >
          <XIcon className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * True when no provider has an enabled model, so sending would fail. Reads the
 * same cached provider list the model selector uses and follows its updates.
 */
export function useModelConfigured(): boolean {
  const [configured, setConfigured] = useState(true);

  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem("qube-providers");
        if (!raw) {
          setConfigured(false);
          return;
        }
        const providers = JSON.parse(raw) as Array<{ enabled?: boolean; models?: Array<{ enabled?: boolean }> }>;
        const any = Array.isArray(providers)
          ? providers.some((p) => p?.enabled && Array.isArray(p.models) && p.models.some((m) => m?.enabled))
          : false;
        setConfigured(any);
      } catch {
        setConfigured(false);
      }
    };
    read();
    window.addEventListener("storage", read);
    window.addEventListener("qube-providers-changed", read);
    return () => {
      window.removeEventListener("storage", read);
      window.removeEventListener("qube-providers-changed", read);
    };
  }, []);

  return configured;
}
