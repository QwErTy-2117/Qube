"use client";

/**
 * Page header — OpenBot's PageHeader treatment: back arrow (when there is
 * somewhere to go back to), page title, and a right-side action slot.
 */

import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import type { FC, ReactNode } from "react";

export const PageHeader: FC<{
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backHref?: string;
  actions?: ReactNode;
}> = ({ title, subtitle, onBack, backHref, actions }) => {
  const router = useRouter();
  const canBack = typeof window !== "undefined" && window.history.length > 1;
  const goBack = () => {
    if (onBack) return onBack();
    if (backHref) return router.push(backHref);
    if (canBack) router.back();
  };
  return (
    <div className="flex min-h-14 shrink-0 items-center gap-3 px-5 pb-1 pt-4">
      {(onBack || backHref || canBack) && (
        <button
          onClick={goBack}
          aria-label="Go back"
          title="Go back"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--qube-control-hover)] hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4.5" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold text-foreground">{title}</h1>
        {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
};
