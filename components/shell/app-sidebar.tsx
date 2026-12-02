"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { APP_NAV, pageForPathname, type AppNavId } from "@/lib/navigation/app-pages";
import { SIDEBAR_RAIL_WIDTH, sidebarWidth, useSidebarStore } from "@/lib/shell/sidebar-store";
import { useUnreadStore } from "@/lib/shell/unread-store";
import { AppsIcon, GoalsIcon, ProvidersIcon, ScheduleIcon, VaultIcon } from "./sidebar-icons";
import { QubeMascot } from "@/components/mascot/qube-mascot";
import { ChatGlyph, SettingsGlyph } from "@/components/ui/glyphs";
import { emitMascot } from "@/components/chat/mascot/mascot-bus";
import { cn } from "@/lib/utils";
import "./app-sidebar.css";

// Each nav row's glyph. The animated SVGs carry their own hover motion; this
// maps a page id to the component that draws it. Settings is rendered
// separately at the bottom, so it is not in this map.
const GLYPHS: Record<AppNavId, (props: { className?: string }) => React.ReactElement> = {
  apps: AppsIcon,
  providers: ProvidersIcon,
  schedule: ScheduleIcon,
  goals: GoalsIcon,
  vault: VaultIcon,
} as const;

/**
 * The app sidebar: the mascot (which always returns to the conversation), the
 * pages, and settings at the bottom. It carries openbot's geometry — 280px by
 * default, 128–400px by drag, an 88px rail when collapsed — and its hover
 * behaviour: every row raises a small black label with the page's name and a
 * one-line description.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const active = pageForPathname(pathname);
  const width = useSidebarStore((s) => s.width);
  const collapsed = useSidebarStore((s) => s.collapsed);
  const hydrate = useSidebarStore((s) => s.hydrate);
  const setWidth = useSidebarStore((s) => s.setWidth);
  const toggle = useSidebarStore((s) => s.toggle);
  const unread = useUnreadStore((s) => s.unread);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const [dragging, setDragging] = useState(false);
  const sizing = useRef<{ startX: number; startWidth: number } | null>(null);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      sizing.current = { startX: event.clientX, startWidth: sidebarWidth(width, collapsed) };
      setDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {}
    },
    [collapsed, width],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const start = sizing.current;
      if (!start) return;
      setWidth(start.startWidth + (event.clientX - start.startX));
    },
    [setWidth],
  );

  const endDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!sizing.current) return;
    sizing.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {}
  }, []);

  const rail = collapsed;
  const resolved = sidebarWidth(width, collapsed);

  return (
    <aside
      className="app-sidebar"
      data-dragging={dragging ? "true" : "false"}
      data-rail={rail ? "true" : "false"}
      style={{ width: resolved }}
      aria-label="Qube"
      data-tour="sidebar"
    >
      {/* Mascot: the way home. It is the agent, so clicking it opens the chat. */}
      <div className={cn("flex h-13 shrink-0 items-center gap-2 px-3 pt-2", rail && "justify-center px-0")}>
        <Link
          href="/"
          onClick={() => emitMascot("jump")}
          aria-label="Qube — open the conversation"
          title="Open the conversation"
          className="relative flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-foreground/6"
        >
          <QubeMascot size={28} />
          {unread ? (
            <span
              data-slot="qube-unread-badge"
              aria-label="New message from Qube"
              className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-[#2f7cf6] shadow-[0_0_0_2px_var(--background)]"
            />
          ) : null}
        </Link>
        {!rail && <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight">Qube</span>}
        <button
          type="button"
          onClick={toggle}
          aria-label={rail ? "Expand the sidebar" : "Collapse the sidebar"}
          title={rail ? "Expand the sidebar" : "Collapse the sidebar"}
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground",
            rail && "hidden",
          )}
        >
          <ChatGlyph size={16} />
        </button>
      </div>

      <nav
        className="mt-3 flex min-h-0 flex-1 flex-col gap-0.5 px-2"
        aria-label="Pages"
      >
        {APP_NAV.map((entry) => {
          const Glyph = GLYPHS[entry.id];
          const isActive = active === entry.id;
          return (
            <Link
              key={entry.id}
              href={entry.href}
              className="app-sidebar-row"
              data-rail={rail ? "true" : "false"}
              aria-current={isActive ? "page" : undefined}
            >
              <Glyph />
              {!rail && <span className="min-w-0 flex-1 truncate">{entry.label}</span>}
              <span className="app-sidebar-label" aria-hidden>
                {entry.label}
                <small>{entry.description}</small>
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="mb-2 flex shrink-0 flex-col gap-0.5 px-2">
        <Link
          href="/settings"
          data-tour="settings"
          className="app-sidebar-row"
          data-rail={rail ? "true" : "false"}
          aria-current={active === "settings" ? "page" : undefined}
        >
          <SettingsGlyph size={18} />
          {!rail && <span className="min-w-0 flex-1 truncate">Settings</span>}
          <span className="app-sidebar-label" aria-hidden>
            Settings
            <small>Preferences, providers, voice and notifications</small>
          </span>
        </Link>
      </div>

      <div
        className="app-sidebar-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the sidebar"
        aria-valuenow={resolved}
        aria-valuemin={SIDEBAR_RAIL_WIDTH}
        data-active={dragging ? "true" : "false"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => setWidth(280)}
      />
    </aside>
  );
}
