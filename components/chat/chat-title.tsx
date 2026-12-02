"use client";

import type { FC, ReactNode } from "react";

/**
 * The strip above the conversation. Qube has one session, so there is no chat
 * name to rename: the header only carries what belongs to the chat itself —
 * today that is the model selector, compressed and flush to the right.
 */
export const ChatHeader: FC<{ children?: ReactNode }> = ({ children }) => (
  <div className="pointer-events-none relative z-50 flex h-11 shrink-0 items-center justify-end px-3">
    {children ? <div className="pointer-events-auto flex min-w-0 items-center gap-1">{children}</div> : null}
  </div>
);
