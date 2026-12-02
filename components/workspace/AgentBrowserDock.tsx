"use client";

import { useEffect, useState } from "react";
import { GlobeIcon } from "lucide-react";

import { useWorkspaceStore } from "@/lib/workspace/store";
import { cn } from "@/lib/utils";

/**
 * The agent browser, collapsed.
 *
 * While the agent browses, the panel takes the right side of the chat. Folded
 * down, it becomes this small preview under the goals card — a rounded
 * rectangle with a subtle border showing the same live pixels. Hovering darkens
 * it and says what clicking does; clicking opens the full panel in the same
 * window, with the sidebar still there.
 */
export function AgentBrowserDock() {
  const open = useWorkspaceStore((s) => s.open);
  const artifact = useWorkspaceStore((s) => s.artifact);
  const minimized = useWorkspaceStore((s) => s.minimized);
  const setMinimized = useWorkspaceStore((s) => s.setMinimized);

  const visible = open && artifact?.kind === "browser" && minimized;
  const frame = useBrowserThumbnail(visible);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => setMinimized(false)}
      aria-label="Open the agent browser"
      title="Open the agent browser"
      className={cn(
        "group relative block h-[124px] w-[208px] overflow-hidden rounded-xl border border-border/70 bg-muted/40",
        "shadow-[0_6px_20px_-10px_rgba(0,0,0,0.25)] transition-colors hover:border-foreground/25",
      )}
    >
      {frame ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={frame} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <span className="flex h-full w-full items-center justify-center">
          <GlobeIcon className="size-6 text-muted-foreground/40" aria-hidden />
        </span>
      )}

      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <span className="rounded-full bg-black/70 px-2.5 py-1 text-[11.5px] font-medium text-white">
          Open the agent browser
        </span>
      </span>
    </button>
  );
}

/**
 * One SSE subscription, throttled to a preview rate. The full panel is not
 * mounted while collapsed, so this is the only consumer of the stream then.
 */
function useBrowserThumbnail(active: boolean): string | null {
  const [frame, setFrame] = useState<string | null>(null);

  useEffect(() => {
    if (!active) {
      setFrame(null);
      return;
    }
    let source: EventSource | null = null;
    let last = 0;
    try {
      source = new EventSource("/api/browser/frames");
      source.addEventListener("frame", (event) => {
        const now = Date.now();
        if (now - last < 700) return;
        last = now;
        try {
          const data = JSON.parse((event as MessageEvent).data as string) as { jpg?: string };
          if (data?.jpg) setFrame(`data:image/jpeg;base64,${data.jpg}`);
        } catch {}
      });
      source.addEventListener("error", () => {
        try {
          source?.close();
        } catch {}
      });
    } catch {}
    return () => {
      try {
        source?.close();
      } catch {}
    };
  }, [active]);

  return frame;
}
