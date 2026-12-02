/**
 * Live tab list for the agent browser — client side.
 *
 * The panel used to show a single URL, so the user could not see that the
 * agent had three tabs open or switch to the one it was working in. This
 * module is the read side only: it fetches the normalised list from
 * /api/browser/tabs (the DevTools endpoint itself is server-only) and caches
 * the result briefly so a tab strip re-render does not re-hit the sidecar.
 *
 * Keep this module free of server-only imports: it is part of the client
 * bundle via components/workspace/BrowserTabStrip.tsx.
 */

export interface BrowserTab {
  /** Chromium's target id; stable for the life of the tab. */
  id: string;
  url: string;
  title: string;
  /** True for the page the agent last acted in. */
  active: boolean;
}

const CACHE_MS = 800;
const TIMEOUT_MS = 4_000;

let cache: { at: number; tabs: BrowserTab[] } | null = null;

/**
 * The current tabs, newest activity first. Returns an empty list when the
 * browser is not running — the caller shows its own empty state.
 */
export async function listBrowserTabs(): Promise<BrowserTab[]> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) return cache.tabs;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let tabs: BrowserTab[] = [];
  try {
    const res = await fetch("/api/browser/tabs", { signal: controller.signal, cache: "no-store" });
    if (res.ok) {
      const body = (await res.json()) as { ok?: boolean; tabs?: BrowserTab[] };
      if (body.ok && Array.isArray(body.tabs)) tabs = body.tabs;
    }
  } catch {
    tabs = [];
  } finally {
    clearTimeout(timer);
  }

  cache = { at: now, tabs };
  return tabs;
}

/** Drop the cache after the agent navigates, so the strip follows immediately. */
export function invalidateBrowserTabs(): void {
  cache = null;
}
