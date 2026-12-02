"use client";

/**
 * Chat UI state. The sidebar is permanently compact, so the old expanded
 * state (EXPAND_KEY / setExpanded / toggleExpanded) is gone — only the
 * search dialog and rename state remain.
 */

import { create } from "zustand";

type ThreadStore = {
  searchOpen: boolean;
  renamingId: string | null;
  setSearchOpen: (v: boolean) => void;
  setRenamingId: (id: string | null) => void;
};

export const useThreadStore = create<ThreadStore>((set) => ({
  searchOpen: false,
  renamingId: null,
  setSearchOpen: (v: boolean) => set({ searchOpen: v }),
  setRenamingId: (id: string | null) => set({ renamingId: id }),
}));
