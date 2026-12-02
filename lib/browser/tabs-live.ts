/**
 * Live tab list for the agent browser.
 *
 * The sidecar exposes Chromium's own `/json/list`, which is the same list the
 * agent drives. The panel used to show a single URL, so the user could not see
 * that the agent had three tabs open or switch to the one it was working in.
 *
 * This module is the read side only: it normalises the targets, drops the
 * internal pages (devtools, new tab, the profile's own chrome), and caches the
 * result briefly so a tab strip re-render does not re-hit the sidecar.
 */

import { getBrowserBaseUrl } from "./managed-chrome";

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

interface RawTarget {
  id?: string;
  type?: string;
  url?: string;
  title?: string;
}

let cache: { at: number; tabs: BrowserTab[] } | null = null;

/** Pages that are not documents a user would recognise. */
function isDocument(target: RawTarget): boolean {
  if (target.type && target.type !== "page") return false;
  const url = String(target.url || "");
  if (!/^https?:\/\//i.test(url)) return false;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(url)) return false;
  return true;
}

function normalise(target: RawTarget, activeId: string | undefined): BrowserTab | null {
  if (!target.id || !isDocument(target)) return null;
  const url = String(target.url || "");
  let title = String(target.title || "").trim();
  if (!title) {
    try {
      title = new URL(url).hostname;
    } catch {
      title = url;
    }
  }
  return { id: target.id, url, title: title.slice(0, 200), active: target.id === activeId };
}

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
    const res = await fetch(`${getBrowserBaseUrl()}/json/list`, { signal: controller.signal, cache: "no-store" });
    if (res.ok) {
      const targets = (await res.json()) as RawTarget[];
      const active = targets.find((target) => target.type === "page" && isDocument(target));
      tabs = targets
        .map((target) => normalise(target, active?.id))
        .filter((tab): tab is BrowserTab => tab !== null);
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