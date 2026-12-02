"use client";

import { useCallback, useEffect, useState } from "react";
import { XIcon } from "lucide-react";

import { invalidateBrowserTabs, listBrowserTabs, type BrowserTab } from "@/lib/browser/tabs-live";
import { cn } from "@/lib/utils";

/**
 * The browser's tab strip.
 *
 * One chip per open page, the active one marked, click to switch. It sits at
 * the top of the panel so the user can see what the agent has open without
 * leaving the chat, and it never changes the sidebar.
 */
export function BrowserTabStrip({
  onSelect,
  refreshKey,
}: {
  /** Called with the target id to activate. */
  onSelect: (tab: BrowserTab) => void;
  /** Change this to re-read the list (a navigation, a new tab). */
  refreshKey?: string | number;
}) {
  const [tabs, setTabs] = useState<BrowserTab[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const next = await listBrowserTabs();
    setTabs(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2_500);
    return () => clearInterval(timer);
  }, [load, refreshKey]);

  const select = (tab: BrowserTab) => {
    invalidateBrowserTabs();
    onSelect(tab);
  };

  if (loading && tabs.length === 0) {
    return <div className="h-9 shrink-0 border-b border-border/60" aria-hidden />;
  }

  if (tabs.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="Browser tabs"
      className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-border/60 px-2 scrollbar-none"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.active}
          onClick={() => select(tab)}
          title={tab.url}
          className={cn(
            "flex h-6 max-w-[190px] shrink-0 items-center gap-1.5 rounded-md px-2 text-[11.5px] transition-colors",
            tab.active
              ? "bg-foreground/10 text-foreground"
              : "text-muted-foreground hover:bg-foreground/6 hover:text-foreground",
          )}
        >
          <span className="truncate">{tab.title}</span>
          {tab.active ? <XIcon className="size-2.5 shrink-0 opacity-40" aria-hidden /> : null}
        </button>
      ))}
    </div>
  );
}