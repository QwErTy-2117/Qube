"use client";

import { create } from "zustand";

/**
 * Sidebar geometry, copied from the reference shell: 280px by default, never
 * narrower than 128px, never wider than 400px, and a compact 88px rail when
 * collapsed. Dragging below the collapse threshold snaps to the rail instead of
 * leaving a sliver too narrow for an icon.
 */
export const SIDEBAR_WIDTH_DEFAULT = 280;
export const SIDEBAR_WIDTH_MIN = 128;
export const SIDEBAR_WIDTH_MAX = 400;
export const SIDEBAR_RAIL_WIDTH = 88;
export const SIDEBAR_COLLAPSE_BELOW = 110;

const WIDTH_KEY = "qube:sidebar-width";
const COLLAPSED_KEY = "qube:sidebar-collapsed";

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(width)));
}

interface SidebarState {
  width: number;
  collapsed: boolean;
  /** True once the persisted values have been applied after mount. */
  ready: boolean;
  hydrate: () => void;
  setWidth: (width: number) => void;
  setCollapsed: (collapsed: boolean) => void;
  toggle: () => void;
}

function persist(width: number, collapsed: boolean) {
  try {
    localStorage.setItem(WIDTH_KEY, String(width));
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {}
}

export const useSidebarStore = create<SidebarState>((set, get) => ({
  width: SIDEBAR_WIDTH_DEFAULT,
  collapsed: false,
  ready: false,

  /** Read the saved geometry once, so SSR and the first paint match. */
  hydrate: () => {
    if (get().ready) return;
    let width = SIDEBAR_WIDTH_DEFAULT;
    let collapsed = false;
    try {
      const saved = Number(localStorage.getItem(WIDTH_KEY));
      if (Number.isFinite(saved) && saved > 0) width = clampSidebarWidth(saved);
      collapsed = localStorage.getItem(COLLAPSED_KEY) === "1";
    } catch {}
    set({ width, collapsed, ready: true });
  },

  setWidth: (width) => {
    const next = clampSidebarWidth(width);
    const collapsed = next < SIDEBAR_COLLAPSE_BELOW;
    const width_ = collapsed ? SIDEBAR_RAIL_WIDTH : next;
    set({ width: width_, collapsed });
    persist(width_, collapsed);
  },

  setCollapsed: (collapsed) => {
    const width = collapsed ? SIDEBAR_RAIL_WIDTH : clampSidebarWidth(get().width);
    set({ width, collapsed });
    persist(width, collapsed);
  },

  toggle: () => {
    const next = !get().collapsed;
    get().setCollapsed(next);
  },
}));

/** The width the shell should reserve right now. */
export function sidebarWidth(width: number, collapsed: boolean): number {
  return collapsed ? SIDEBAR_RAIL_WIDTH : clampSidebarWidth(width);
}
