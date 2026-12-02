"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuiState } from "@assistant-ui/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { XIcon, GlobeIcon, AlertTriangleIcon, RotateCwIcon, ArrowUpIcon, ArrowLeftIcon, ArrowRightIcon, Minimize2Icon } from "lucide-react";
import { useWorkspaceStore } from "@/lib/workspace/store";
import { BrowserTeachBar } from "@/components/workspace/BrowserTeachBar";
import { BrowserTabStrip } from "@/components/workspace/BrowserTabStrip";
import { QubeMascot } from "@/components/mascot/qube-mascot";
import { mapToPage, type PageViewport } from "@/lib/browser/view-coords";
import { createFrameQueue } from "@/lib/browser/frame-queue";

type Health = {
  browser?: { running: boolean; listening: boolean; pid: number; port: number };
  frames?: { watchers: number; framesDelivered: number; lastFrameAt: number | null; lastError: string | null };
} | null;

/** base64 JPEG (CDP screencast) → bytes for createImageBitmap. */
function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Decode one screencast JPEG and paint it on the canvas. Off-main-thread
 * decode via createImageBitmap (OpenBot's approach); an <img> decode is the
 * fallback for engines without it. The canvas keeps the bitmap's own pixel
 * size and is CSS-fitted with object-fit: contain, so the contain-fit
 * mapping in view-coords stays exact.
 */
async function drawFrameToCanvas(canvas: HTMLCanvasElement | null, jpg: string): Promise<void> {
  if (!canvas) return;
  const bytes = base64ToBytes(jpg);
  if (!bytes) return;
  const blob = new Blob([bytes], { type: "image/jpeg" });
  let bitmap: ImageBitmap | HTMLImageElement;
  if (typeof createImageBitmap === "function") {
    bitmap = await createImageBitmap(blob);
  } else {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      bitmap = img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const width = bitmap instanceof HTMLImageElement ? bitmap.naturalWidth : bitmap.width;
    const height = bitmap instanceof HTMLImageElement ? bitmap.naturalHeight : bitmap.height;
    if (width > 0 && height > 0 && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  } finally {
    if (typeof ImageBitmap !== "undefined" && bitmap instanceof ImageBitmap) bitmap.close();
  }
}

/**
 * Browser side panel: the SAME live browser the agent drives, rendered as
 * its screencast pixels — one shared Chromium, one session, one truth.
 * (An earlier proxy-iframe view re-fetched pages server-side with throwaway
 * cookies, so the user saw a different cart/session than the agent. That
 * split is gone: this panel shows the managed browser itself.)
 * Clicks, wheel and typing are forwarded into the page through
 * /api/browser/input (same CDP pipe the agent uses). The window is never
 * closed automatically; only the X button (or app shutdown) ends the
 * session. A Retry control recovers a wedged browser.
 */
export function BrowserPanel() {
  const open = useWorkspaceStore((s) => s.open);
  const artifact = useWorkspaceStore((s) => s.artifact);
  const width = useWorkspaceStore((s) => s.width);
  const closeWorkspace = useWorkspaceStore((s) => s.closeWorkspace);
  const setMinimized = useWorkspaceStore((s) => s.setMinimized);
  const setWidth = useWorkspaceStore((s) => s.setWidth);
  const reduceMotion = useReducedMotion();
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const [liveUrl, setLiveUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health>(null);
  const [restarting, setRestarting] = useState(false);
  const [esKey, setEsKey] = useState(0);
  const hasFrameRef = useRef(false);
  const lastActivityRef = useRef(0);
  const lastReconnectRef = useRef(0);
  // liveUrl mirror for change-checks without re-rendering on every frame.
  const liveUrlRef = useRef("");
  // While the user types in the URL bar, stream updates must NOT overwrite it.
  const editingUrlRef = useRef(false);
  const minimized = useWorkspaceStore((s) => s.minimized);
  const running = useAuiState((s) => s.thread.isRunning);
  // Folded down, the small preview under the goals card owns the view.
  const show = open && artifact?.kind === "browser" && !minimized;
  const [navUrl, setNavUrl] = useState("");
  const [navigating, setNavigating] = useState(false);
  const [navError, setNavError] = useState<string | null>(null);
  // Latest viewport metrics from the screencast (page CSS pixels) — clicks
  // and wheel map through these, never through the JPEG's own pixel size.
  const metaRef = useRef<PageViewport | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // One decode in flight, newest waiting frame kept: a slow webview must not
  // drift behind the browser by drawing a backlog.
  const frameQueueRef = useRef<ReturnType<typeof createFrameQueue<string>> | null>(null);
  const lastMoveRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  const noteActivity = () => {
    lastActivityRef.current = Date.now();
  };

  const setLiveUrlIfChanged = (url: string) => {
    if (url && url !== liveUrlRef.current) {
      liveUrlRef.current = url;
      setLiveUrl(url);
      // Keep the bar AND travel history in sync when the user is NOT typing.
      // The live screenshot IS the view, so no separate view URL exists.
      if (!editingUrlRef.current) {
        setNavUrl(url);
        pushTravel(url);
      }
    }
  };

  const onDrag = useCallback((e: MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setWidth(d.startW + (d.startX - e.clientX));
  }, [setWidth]);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    document.removeEventListener("mousemove", onDrag);
    document.removeEventListener("mouseup", endDrag);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, [onDrag]);

  const startDrag = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startW: useWorkspaceStore.getState().width };
    document.addEventListener("mousemove", onDrag);
    document.addEventListener("mouseup", endDrag);
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
  }, [onDrag, endDrag]);

  useEffect(() => () => {
    document.removeEventListener("mousemove", onDrag);
    document.removeEventListener("mouseup", endDrag);
  }, [onDrag, endDrag]);

  useEffect(() => {
    const queue = createFrameQueue<string>((jpg) => drawFrameToCanvas(canvasRef.current, jpg));
    frameQueueRef.current = queue;
    return () => {
      queue.stop();
      frameQueueRef.current = null;
    };
  }, []);

  // Freshness watchdog: if nothing (frame or URL tick) arrives for a
  // while, force a stream reconnect — a wedged pipe otherwise freezes the
  // panel on a stale screenshot with no indication. At most once per 15s.
  useEffect(() => {
    if (!show) return;
    lastActivityRef.current = Date.now();
    const timer = setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs > 15000 && Date.now() - lastReconnectRef.current > 15000) {
        lastReconnectRef.current = Date.now();
        setEsKey((k) => k + 1);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [show, esKey]);

  // Stream live frames while the panel is visible.
  useEffect(() => {
    if (!show) return;
    let es: EventSource | null = null;
    let closed = false;
    hasFrameRef.current = false;
    setError(null);
    setHealth(null);
    try {
      es = new EventSource("/api/browser/frames");
      const markLive = () => {
        noteActivity();
        if (!hasFrameRef.current) {
          hasFrameRef.current = true;
          setHasFrame(true);
          setError(null);
          setHealth(null);
        }
      };
      es.addEventListener("frame", (ev) => {
        try {
          // Paint straight onto the canvas through a latest-frame queue: no
          // React state per frame, and no backlog when decode is slower than
          // the stream. URL ticks keep the bar following the agent. Frame
          // URLs can lag behind navigation — never let them overwrite what
          // the user is typing, and only re-render on actual change.
          const data = JSON.parse((ev as MessageEvent).data) as {
            jpg?: string;
            url?: string;
            meta?: PageViewport | null;
          };
          if (data.meta && typeof data.meta.deviceWidth === "number") {
            metaRef.current = {
              deviceWidth: data.meta.deviceWidth,
              deviceHeight: data.meta.deviceHeight ?? 0,
            };
          }
          if (typeof data.jpg === "string" && data.jpg.length > 0) {
            frameQueueRef.current?.offer(data.jpg);
            markLive();
          }
          if (typeof data.url === "string" && data.url) {
            setLiveUrlIfChanged(data.url);
            markLive();
          }
        } catch {}
      });
      es.addEventListener("url", (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { url?: string };
          if (typeof data.url === "string" && data.url) {
            setLiveUrlIfChanged(data.url);
            markLive();
          }
        } catch {}
      });
      es.addEventListener("error", (ev) => {
        try {
          const data = JSON.parse(((ev as MessageEvent).data as string) || "{}") as { message?: string };
          if (data?.message && !closed) setError(data.message);
        } catch {}
      });
      es.onerror = () => {
        if (closed) return;
        // Connection dropped before any frame: fetch health NOW so the
        // panel shows the reason (+ Retry) instead of hanging on "Connecting…".
        if (!hasFrameRef.current) {
          setError((prev) => prev ?? "Connecting to the browser…");
          fetch("/api/browser/health", { cache: "no-store" })
            .then((r) => r.json().catch(() => null))
            .then((data) => {
              if (closed || hasFrameRef.current) return;
              if (data) {
                setHealth(data);
                const b = (data as Health)?.browser;
                const f = (data as Health)?.frames;
                if (b && (!b.running || !b.listening)) {
                  setError(
                    !b.running
                      ? "The browser process isn't running."
                      : "The browser is running but its control endpoint isn't answering."
                  );
                } else if (f?.lastError) {
                  setError(f.lastError);
                }
              } else {
                setError("Lost connection to the browser view.");
              }
            })
            .catch(() => {
              if (!closed && !hasFrameRef.current) setError("Lost connection to the browser view.");
            });
        }
      };
      // Starvation watchdog: no real frame within 8s → fetch health so the
      // panel shows the actual reason (not a black void) + a Retry button.
      const starve = setTimeout(async () => {
        if (closed || hasFrameRef.current) return;
        try {
          const res = await fetch("/api/browser/health", { cache: "no-store" });
          const data = (await res.json().catch(() => null)) as Health;
          if (!closed && !hasFrameRef.current) setHealth(data);
        } catch {}
      }, 8000);
      return () => {
        closed = true;
        clearTimeout(starve);
        try { es?.close(); } catch {}
        es = null;
      };
    } catch {
      setError("Could not open the live view.");
    }
    return () => {
      closed = true;
      try { es?.close(); } catch {}
      es = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, esKey]);

  const handleRetry = async () => {
    setRestarting(true);
    setHealth(null);
    try {
      await fetch("/api/browser/restart", { method: "POST" });
    } catch {}
    setRestarting(false);
    // Reconnect the stream; a fresh frame clears the diagnostics.
    setEsKey((k) => k + 1);
  };

  // Committed-navigation history for back/forward. Kept in a ref (not
  // state) so the SSE handler — a long-lived closure — always sees fresh
  // values; `travelTick` re-renders for the button disabled-states.
  const travelRef = useRef<{ entries: string[]; idx: number }>({ entries: [], idx: -1 });
  const [travelTick, setTravelTick] = useState(0);
  void travelTick;
  const travel = travelRef.current;

  const pushTravel = (url: string) => {
    const t = travelRef.current;
    if (t.entries[t.idx] === url) return;
    const entries = [...t.entries.slice(0, t.idx + 1), url];
    travelRef.current = { entries, idx: entries.length - 1 };
    setTravelTick((x) => x + 1);
  };

  const commitNavigate = async (target?: string, pushHist = true) => {
    const v = (target ?? navUrl).trim();
    if (!v || navigating) return;
    const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    editingUrlRef.current = false;
    setNavigating(true);
    setNavError(null);
    setNavUrl(url);
    liveUrlRef.current = url;
    setLiveUrl(url);
    // The screencast follows the navigation on its own; the bar updates now
    // so the user sees where they are going without waiting for the pixels.
    if (pushHist) pushTravel(url);
    try {
      const res = await fetch("/api/browser/input", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "navigate", url }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || (data && data.error)) {
        throw new Error((data && data.error) || `Navigation failed (${res.status})`);
      }
      urlInputRef.current?.blur();
    } catch (e) {
      // Keep the typed URL so the user can retry; show why it failed.
      editingUrlRef.current = true;
      setNavError(e instanceof Error ? e.message : String(e));
    } finally {
      setNavigating(false);
    }
  };

  const goBack = () => {
    const t = travelRef.current;
    if (t.idx <= 0 || navigating) return;
    travelRef.current = { entries: t.entries, idx: t.idx - 1 };
    setTravelTick((x) => x + 1);
    void commitNavigate(t.entries[t.idx - 1], false);
  };

  const goForward = () => {
    const t = travelRef.current;
    if (t.idx >= t.entries.length - 1 || navigating) return;
    travelRef.current = { entries: t.entries, idx: t.idx + 1 };
    setTravelTick((x) => x + 1);
    void commitNavigate(t.entries[t.idx + 1], false);
  };

  const dur = reduceMotion ? 0.01 : 0.22;
  const showDiagnostics = !hasFrame && (error || health);

  // Forward user input into the live browser (same CDP pipe the agent
  // uses). Fire-and-forget: the screencast shows the result.
  const postInput = (body: Record<string, unknown>) => {
    noteActivity();
    try {
      fetch("/api/browser/input", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).catch(() => {});
    } catch {}
  };

  const pagePoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    return mapToPage(clientX, clientY, { left: r.left, top: r.top, width: r.width, height: r.height }, metaRef.current);
  };

  const onViewMouseDown = (e: React.MouseEvent) => {
    // Focus so typing goes to the page afterwards.
    try {
      containerRef.current?.focus({ preventScroll: true });
    } catch {
      try {
        containerRef.current?.focus();
      } catch {}
    }
    const p = pagePoint(e.clientX, e.clientY);
    if (!p) return;
    const button = e.button === 2 ? "right" : e.button === 1 ? "middle" : "left";
    postInput({ type: "click", x: p.x, y: p.y, button });
  };

  const onViewMouseMove = (e: React.MouseEvent) => {
    // Hover states at most ~12/s — the page doesn't need every pixel.
    const now = Date.now();
    if (now - lastMoveRef.current < 80) return;
    lastMoveRef.current = now;
    const p = pagePoint(e.clientX, e.clientY);
    if (!p) return;
    postInput({ type: "move", x: p.x, y: p.y });
  };

  const onViewKeyDown = (e: React.KeyboardEvent) => {
    // Modifier-only presses carry no input.
    if (e.key === "Control" || e.key === "Shift" || e.key === "Alt" || e.key === "Meta") return;
    e.preventDefault();
    const modifiers: string[] = [];
    if (e.ctrlKey) modifiers.push("ctrl");
    if (e.altKey) modifiers.push("alt");
    if (e.metaKey) modifiers.push("meta");
    if (e.shiftKey) modifiers.push("shift");
    postInput({ type: "key", key: e.key, modifiers });
  };

  // Wheel must be non-passive to keep the app from scrolling instead of the
  // page (React's onWheel can't preventDefault).
  useEffect(() => {
    if (!show) return;
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = (() => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const r = canvas.getBoundingClientRect();
        return mapToPage(e.clientX, e.clientY, { left: r.left, top: r.top, width: r.width, height: r.height }, metaRef.current);
      })();
      noteActivity();
      try {
        fetch("/api/browser/input", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "wheel",
            x: p?.x ?? 0,
            y: p?.y ?? 0,
            deltaX: Math.round(e.deltaX),
            deltaY: Math.round(e.deltaY),
          }),
        }).catch(() => {});
      } catch {}
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
    };
  }, [show, hasFrame]);

  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.aside
          key="browser-panel"
          initial={{ opacity: 0, x: reduceMotion ? 0 : 48 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: reduceMotion ? 0 : 48 }}
          transition={{ duration: dur, ease: "easeOut" }}
          style={{ width }}
          className="relative flex h-full shrink-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-background shadow-[0_8px_32px_-12px_rgba(0,0,0,0.18)]"
        >
          {/* Resizer */}
          <div onMouseDown={startDrag} role="separator" aria-orientation="vertical" aria-label="Resize browser panel"
            className="absolute top-0 bottom-0 left-0 z-20 w-2 cursor-ew-resize touch-none">
            <div className="mx-auto mt-[45%] h-10 w-1 rounded-full bg-border/70 opacity-0 transition hover:opacity-100" />
          </div>

          {/* What the agent has open: one chip per page, click to switch. */}
          <BrowserTabStrip
            refreshKey={liveUrl}
            onSelect={(tab) => {
              // Through the API route: computer-use touches Node built-ins
              // that cannot be bundled for the browser.
              void fetch("/api/browser/activate", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ targetId: tab.id }),
              })
                .then(() => {
                  setNavUrl(tab.url);
                  setLiveUrlIfChanged(tab.url);
                })
                .catch(() => {});
            }}
          />

          {/* Who is driving: the mascot holds the state, so the panel never
              makes the user guess whether the agent is still in here. */}
          <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5">
            <QubeMascot size={16} mood={running ? "working" : "idle"} />
            <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
              {running ? "Qube is using the browser" : "Qube is done here"}
            </span>
          </div>

          {/* Live view — the shared browser's own pixels. What you see is
              exactly what the agent sees (same session, same cart). Click to
              focus, then click/scroll/type directly in the page. */}
          <div
            ref={containerRef}
            tabIndex={0}
            onMouseDown={onViewMouseDown}
            onMouseMove={onViewMouseMove}
            onKeyDown={onViewKeyDown}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Live browser. Click to interact, type once focused."
            className="relative min-h-0 flex-1 cursor-pointer overflow-hidden bg-white outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            {showDiagnostics ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                <AlertTriangleIcon className="size-8 text-muted-foreground/40" />
                <p className="max-w-[280px] truncate font-mono text-xs text-muted-foreground">
                  {liveUrl || "Browser view unavailable"}
                </p>
                <p className="max-w-[300px] text-sm font-medium text-foreground/80">
                  {error ||
                    (health?.browser && !health.browser.running
                      ? "The browser process isn't running."
                      : health?.browser && !health.browser.listening
                        ? "The browser is running but its control endpoint isn't answering."
                        : health?.frames?.lastError ||
                          "The browser isn't sending frames yet.")}
                </p>
                {health?.browser && (
                  <p className="max-w-[300px] font-mono text-[11px] leading-relaxed text-muted-foreground">
                    process: {health.browser.running ? `running (pid ${health.browser.pid})` : "not running"} ·{" "}
                    endpoint: {health.browser.listening ? "listening" : "not listening"} ·{" "}
                    frames: {health.frames?.framesDelivered ?? 0}
                  </p>
                )}
                <button
                  onClick={handleRetry}
                  disabled={restarting}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                >
                  <RotateCwIcon className={`size-3.5 ${restarting ? "animate-spin" : ""}`} />
                  {restarting ? "Restarting…" : "Retry"}
                </button>
              </div>
            ) : (
              <div className="absolute inset-0 bg-white">
                <canvas
                  ref={canvasRef}
                  role="img"
                  aria-label={liveUrl || "Live browser"}
                  title={liveUrl || "Live browser"}
                  className="absolute inset-0 h-full w-full bg-white object-contain"
                />
                {!hasFrame && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background p-6 text-center">
                    <GlobeIcon className="size-8 text-muted-foreground/40" />
                    <p className="text-sm font-medium text-foreground/80">Waiting for the browser…</p>
                    <p className="max-w-[260px] text-xs text-muted-foreground">Ask the agent to browse and the live window appears here — you can also type a URL above and click around.</p>
                  </div>
                )}
                {navigating && (
                  <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-[11px] font-medium text-white">
                    Navigating…
                  </div>
                )}
              </div>
            )}
          </div>
          <BrowserTeachBar />

          {/* Bottom bar — back/forward + single rounded typing container (Go centered inside, outer buttons same height, all rounded) */}
          <div className="flex items-center gap-1.5 border-t border-border/60 px-2 py-1.5">
            <button
              onClick={goBack}
              disabled={travel.idx <= 0 || navigating}
              title="Go back"
              aria-label="Go back"
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/50 bg-muted/60 text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-40"
            >
              <ArrowLeftIcon className="size-4" />
            </button>
            <button
              onClick={goForward}
              disabled={travel.idx >= travel.entries.length - 1 || navigating}
              title="Go forward"
              aria-label="Go forward"
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/50 bg-muted/60 text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-40"
            >
              <ArrowRightIcon className="size-4" />
            </button>
            <div className={`flex h-8 flex-1 items-center gap-2 rounded-full bg-muted/60 pl-3 pr-1 border transition-colors ${navError ? "border-red-500/60 focus-within:bg-background" : "border-border/50 focus-within:border-border focus-within:bg-background"}`}>
              <GlobeIcon className="size-4 shrink-0 text-muted-foreground" />
              <input
                ref={urlInputRef}
                value={navUrl}
                onChange={(e) => {
                  setNavUrl(e.target.value);
                  if (navError) setNavError(null);
                }}
                onFocus={() => {
                  editingUrlRef.current = true;
                }}
                onBlur={() => {
                  // Stop shielding the bar once the user leaves it; if they
                  // typed nothing new, fall back to the live page URL.
                  editingUrlRef.current = false;
                  if (!navUrl.trim() && liveUrlRef.current) setNavUrl(liveUrlRef.current);
                }}
                onKeyDown={(e) => {
                  // Never let URL-bar keys bubble to the page handler above.
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void commitNavigate();
                  } else if (e.key === "Escape") {
                    // Abandon the edit and restore the live URL.
                    editingUrlRef.current = false;
                    if (liveUrlRef.current) setNavUrl(liveUrlRef.current);
                    urlInputRef.current?.blur();
                  }
                }}
                placeholder={liveUrl || "https://"}
                title={navError || liveUrl || undefined}
                aria-label="Browser URL"
                className="min-w-0 flex-1 bg-transparent text-[13px] leading-none outline-none placeholder:text-muted-foreground"
              />
              <button
                onClick={() => void commitNavigate()}
                disabled={navigating || !navUrl.trim()}
                aria-label="Go"
                title={navError || "Go to URL"}
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                <ArrowUpIcon className={`size-3.5 ${navigating ? "animate-pulse" : ""}`} />
              </button>
            </div>
            <button
              onClick={() => setMinimized(true)}
              aria-label="Return to chat"
              title="Return to chat"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted/60 text-muted-foreground transition hover:bg-accent hover:text-foreground"
            >
              <Minimize2Icon className="size-4" />
            </button>
            <button onClick={closeWorkspace} aria-label="Close browser panel"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted/60 text-muted-foreground transition hover:bg-accent hover:text-foreground">
              <XIcon className="size-4" />
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
