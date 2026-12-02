"use client";

/**
 * Agent browser dock (OpenBot browser experience).
 *
 * Collapsed: a small rounded preview of the agent's live browser in the far
 * right rail. On hover it darkens and shows "Open agent browser".
 * Expanded: the browser view expands WITHIN the chat area (the sidebar stays
 * visible — it never becomes an application-wide page); the chat area swaps
 * to the browser and a "Back to chat" button sits at the top right.
 *
 * The preview streams the same screencast the expanded view uses — one
 * shared live browser, one truth.
 */

import { useEffect, useRef, useState, type FC } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useWorkspaceStore } from "@/lib/workspace/store";
import { drawFrameToCanvas } from "./browser-frame";

type FrameMsg = { jpg?: string; url?: string };

export const BrowserDock: FC = () => {
  const open = useWorkspaceStore((s) => s.open);
  const artifact = useWorkspaceStore((s) => s.artifact);
  const [hasFrame, setHasFrame] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const queueRef = useRef<((jpg: string) => void) | null>(null);
  const show = open && artifact?.kind === "browser";

  useEffect(() => {
    if (!show) return;
    let es: EventSource | null = null;
    let closed = false;
    try {
      es = new EventSource("/api/browser/frames");
      es.addEventListener("frame", (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as FrameMsg;
          if (typeof data.jpg === "string" && data.jpg.length > 0) {
            queueRef.current?.(data.jpg);
            if (!hasFrame) setHasFrame(true);
          }
        } catch {}
      });
      es.onerror = () => {};
    } catch {}
    return () => {
      closed = true;
      try {
        es?.close();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  useEffect(() => {
    // One decode in flight; newest frame wins.
    let busy = false;
    let latest: string | null = null;
    const pump = () => {
      if (busy || !latest) return;
      const jpg = latest;
      latest = null;
      busy = true;
      drawFrameToCanvas(canvasRef.current, jpg).finally(() => {
        busy = false;
        pump();
      });
    };
    queueRef.current = (jpg) => {
      latest = jpg;
      pump();
    };
    return () => {
      queueRef.current = null;
    };
  }, []);

  if (!show) return null;

  return (
    <motion.div
      layout
      className="hidden w-[220px] shrink-0 flex-col gap-2 md:flex"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
    >
      <button
        type="button"
        onClick={() => (useWorkspaceStore.getState() as any).setBrowserExpanded?.(true)}
        className="group relative h-[150px] w-full overflow-hidden rounded-[var(--openbot-radius-lg)] border border-[var(--qube-border)] bg-[var(--qube-surface)] text-left transition-colors hover:border-[var(--qube-border-strong)]"
        aria-label="Open agent browser"
        data-testid="browser-dock-preview"
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full object-cover opacity-90"
          style={{ display: hasFrame ? "block" : "none" }}
        />
        {!hasFrame && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <svg viewBox="0 0 24 24" className="size-5 opacity-70" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18" />
            </svg>
            <span className="text-xs">Agent browser</span>
          </div>
        )}
        {/* Hover treatment: darken + label */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-150 group-hover:bg-black/45 group-hover:opacity-100">
          <span className="text-xs font-medium text-white">Open agent browser</span>
        </div>
      </button>
    </motion.div>
  );
};

/** Expanded-state store slice lives next to the workspace store. */
export function useBrowserExpanded(): [boolean, (v: boolean) => void] {
  const expanded = useWorkspaceStore((s) => (s as any).browserExpanded === true);
  return [expanded, (v: boolean) => setBrowserExpanded(v)];
}

export function setBrowserExpanded(v: boolean) {
  try {
    const store = useWorkspaceStore.getState() as any;
    if (typeof store.setBrowserExpanded === "function") store.setBrowserExpanded(v);
  } catch {}
}

// Re-export the animation wrapper used by the expanded header.
export const DockTransition: FC<{ children: React.ReactNode }> = ({ children }) => (
  <AnimatePresence initial={false}>
    <motion.div key="dock" className="contents">{children}</motion.div>
  </AnimatePresence>
);
