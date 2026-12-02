"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { MainChat } from "@/components/chat/main-chat";
import { AppShell as Shell } from "@/components/shell/app-shell";

/**
 * Persistent app shell: the compact sidebar + the active page. The main
 * conversation (thread UI, composer, browser dock) mounts once and survives
 * / ↔ /chat/[id] client-side navigations; section pages (/goals,
 * /scheduling, /apps, /vault, /settings) replace the chat area.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const isChatRoute = pathname === "/" || pathname.startsWith("/chat");
  return <Shell>{isChatRoute ? <MainChat /> : children}</Shell>;
}
