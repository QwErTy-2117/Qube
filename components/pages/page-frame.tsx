"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The frame every non-chat page uses: a titled panel with its own scroll area,
 * inside the app's one background. Proportions follow the reference shell's
 * settings pages — a 22px title, a muted one-line description, and generous
 * horizontal padding so the content reads as a page, not a dialog.
 */
export function PageFrame({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex h-full min-h-0 w-full flex-col overflow-hidden", className)}>
      <header className="flex shrink-0 items-start justify-between gap-6 px-8 pb-4 pt-7">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight">{title}</h1>
          {description ? (
            <p className="mt-1 max-w-[560px] text-[13px] leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-10">{children}</div>
    </section>
  );
}
