"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuiState } from "@assistant-ui/react";
import { useWorkspaceStore } from "@/lib/workspace/store";

/**
 * One conversation, one URL.
 *
 * Qube no longer has a chat per thread: the assistant lives in a single
 * continuous session, so the conversation is always `/`. Nothing here creates
 * or switches threads — landing on `/` must never reset the session, and old
 * `/chat/<id>` links are sent home instead of restoring a fragment of history.
 */
export function ThreadUrlSync() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    if (pathname === "/chat" || pathname.startsWith("/chat/")) {
      router.replace("/");
    }
  }, [pathname, router]);

  return null;
}

/**
 * Closes the live browser panel when the session itself resets (hard reset,
 * model switch that rebuilds the thread). Qube has one conversation, so this
 * only fires on a genuine rebuild, never on navigation: the browser mirrors a
 * live agent session and must not linger into a fresh one.
 */
export function WorkspaceThreadReset() {
  const mainId = useAuiState((s) => (s.threads as any)?.mainThreadId as string | undefined);
  const prevMainRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const prev = prevMainRef.current;
    if (mainId) prevMainRef.current = mainId;
    if (!mainId) return;
    if (prev === undefined || prev === mainId) return;
    try {
      const st = useWorkspaceStore.getState();
      if (st.open && st.artifact?.kind === "browser") st.closeWorkspace();
    } catch {}
  }, [mainId]);

  return null;
}
