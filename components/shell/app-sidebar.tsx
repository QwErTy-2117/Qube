"use client";

/**
 * App sidebar — permanently compact (OpenBot compact proportions).
 *
 * The expanded sidebar view was removed entirely per the redesign: there is
 * no expand toggle, no hover expansion, and no persisted width state. The
 * rail is a fixed 52px column of icon buttons in OpenBot's style:
 *   - 12px inline padding (sidebar-compact .agent-list)
 *   - 36px control targets (--openbot-control-lg)
 *   - 20px glyphs (--openbot-icon-lg)
 *   - hover = --openbot-bg-control-hover, selected = control-active + fg
 *   - small BLACK tooltips on hover (OpenBot's row tooltip treatment)
 *
 * Navigation: Main Chat (mascot), Apps, Scheduling, Goals, Vault — plus
 * Settings pinned to the bottom, visually separated. There is deliberately
 * no Tasks item: Goals is the only user-facing goal/task section.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FC } from "react";
import { Mascot2D } from "@/components/chat/mascot/Mascot2D";
import { emitMascot } from "@/components/chat/mascot/mascot-bus";
import { OnboardingModal } from "@/components/shared/onboarding-dialog";
import { GuidedTour } from "@/components/onboarding/guided-tour";
import { unreadEvents } from "@/lib/agent/session-events-client";
import { AppsNavIcon, GoalsNavIcon, SchedulingNavIcon, SettingsNavIcon, VaultNavIcon } from "./nav-icons";
import { cn } from "@/lib/utils";

const ROW = "group relative flex size-9 items-center justify-center rounded-lg transition-colors duration-150";
const ROW_IDLE = "hover:bg-[var(--qube-control-hover)]";
const ROW_ACTIVE = "bg-[var(--qube-control-active)]";

/** Small black tooltip — OpenBot's hover treatment for the compact rail. */
export const RailTooltip: FC<{ label: string; side?: "right" | "bottom" }> = ({ label, side = "right" }) => (
  <span
    role="tooltip"
    className={cn(
      "pointer-events-none absolute z-[var(--qube-layer-tooltip,240)] whitespace-nowrap rounded-md bg-black px-2 py-1 text-[11px] font-medium leading-none text-white opacity-0 shadow-md transition-all duration-150 group-hover:opacity-100",
      side === "right" ? "left-[calc(100%+10px)] top-1/2 -translate-x-1 group-hover:translate-x-0" : "",
      side === "bottom" ? "top-[calc(100%+8px)] left-1/2 -translate-y-1 -translate-x-1/2 group-hover:translate-y-0" : "",
    )}
  >
    {label}
  </span>
);

type NavItem = {
  href: string;
  label: string;
  icon: FC<{ active?: boolean }>;
};

const MAIN_NAV: NavItem[] = [
  { href: "/", label: "Main Chat", icon: () => <span aria-hidden /> },
  { href: "/apps", label: "Apps", icon: ({ active }) => <AppsNavIcon active={active} /> },
  { href: "/scheduling", label: "Scheduling", icon: ({ active }) => <SchedulingNavIcon active={active} /> },
  { href: "/goals", label: "Goals", icon: ({ active }) => <GoalsNavIcon active={active} /> },
  { href: "/vault", label: "Vault", icon: ({ active }) => <VaultNavIcon active={active} /> },
];

export const AppSidebar: FC = () => {
  const pathname = usePathname() || "/";
  const [chatUnread, setChatUnread] = useState(0);

  // Unread session events drive a small badge on the Main Chat icon — the
  // rail is where the user notices "Qube has something to tell me".
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const count = await unreadEvents();
        if (!cancelled) setChatUnread(count);
      } catch {}
    };
    void load();
    const t = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [pathname]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/chat") : pathname.startsWith(href));

  return (
    <aside
      aria-label="Qube navigation"
      className="flex h-full w-[52px] shrink-0 flex-col items-center overflow-hidden bg-[var(--qube-sidebar)] select-none"
      data-tauri-no-drag-region
    >
      <OnboardingModal />
      <GuidedTour />
      <nav className="flex min-h-0 flex-1 flex-col items-center gap-1 px-[6px] pt-2">
        {/* Main Chat — the Qube mascot itself is the icon */}
        <Link
          href="/"
          data-tour="chat"
          className={cn(ROW, isActive("/") ? ROW_ACTIVE : ROW_IDLE)}
          onClick={() => emitMascot("jump")}
          aria-label="Main Chat"
        >
          <Mascot2D size={26} trackPointer={false} />
          <RailTooltip label="Main Chat" />
          {chatUnread > 0 && (
            <span
              aria-label={`${chatUnread} unread updates`}
              className="absolute -right-0.5 top-0.5 size-2 rounded-full bg-[var(--openbot-unread-surface)] ring-2 ring-[var(--qube-sidebar)]"
            />
          )}
        </Link>

        {MAIN_NAV.filter((i) => i.href !== "/").map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} data-tour={item.label.toLowerCase()} className={cn(ROW, active ? ROW_ACTIVE : ROW_IDLE)} aria-label={item.label}>
              <Icon active={active} />
              <RailTooltip label={item.label} />
            </Link>
          );
        })}
      </nav>

      {/* Settings — pinned to the bottom, separated from the main nav */}
      <div className="flex w-full shrink-0 flex-col items-center gap-1 px-[6px] pb-3 pt-2">
        <div className="mb-2 h-px w-6 bg-[var(--qube-border)]" aria-hidden />
        <Link
          href="/settings"
          data-tour="settings"
          className={cn(ROW, isActive("/settings") ? ROW_ACTIVE : ROW_IDLE)}
          aria-label="Settings"
        >
          <SettingsNavIcon active={isActive("/settings")} />
          <RailTooltip label="Settings" />
        </Link>
      </div>
    </aside>
  );
};
