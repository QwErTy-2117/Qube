"use client";

/**
 * Persistent app shell: the compact sidebar mounts ONCE per full page load
 * and survives client-side navigation between the main chat and the
 * dedicated section pages (/goals, /scheduling, /apps, /vault, /settings).
 *
 * The sidebar is permanently compact — there is no expanded state anywhere
 * in the app (see components/shell/app-sidebar.tsx).
 */

import type { ReactNode } from "react";
import { AppSidebar } from "@/components/shell/app-sidebar";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--qube-canvas)]">
      <AppSidebar />
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  );
}
