/**
 * Server side of the live tab list.
 *
 * Reads Chromium's own `/json/list` through the managed browser's DevTools
 * endpoint. This module touches `managed-chrome`, which uses Node built-ins,
 * so it must only be imported from server code (the /api/browser/tabs route);
 * the client fetches that route through `tabs-live.ts`.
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

const TIMEOUT_MS = 4_000;

interface RawTarget {
  id?: string;
  type?: string;
  url?: string;
  title?: string;
}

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
export async function fetchBrowserTabs(): Promise<BrowserTab[]> {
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
  return tabs;
}
