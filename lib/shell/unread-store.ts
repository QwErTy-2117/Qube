"use client";

import { create } from "zustand";

/**
 * Unread state for the one conversation.
 *
 * Qube has a single session, so "unread" means the agent finished a message
 * while the window was hidden or out of focus. The badge lives on the sidebar's
 * mascot (the conversation's entry point) and in the window title; looking at
 * the conversation clears it.
 */
interface UnreadState {
  unread: boolean;
  markUnread: () => void;
  markRead: () => void;
}

export const useUnreadStore = create<UnreadState>((set) => ({
  unread: false,
  markUnread: () => set({ unread: true }),
  markRead: () => set((state) => (state.unread ? { unread: false } : state)),
}));
