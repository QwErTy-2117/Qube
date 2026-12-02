"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuiState } from "@assistant-ui/react";
import { SmilePlusIcon } from "lucide-react";

import {
  REACTION_EMOJI,
  reactionsFor,
  readReactions,
  toggleReaction,
  writeReactions,
  type ReactionMap,
} from "@/lib/chat/reactions";
import { cn } from "@/lib/utils";

/**
 * Reactions under a message: the ones already chosen as pills, plus a small
 * picker. Clicking a pill removes it; clicking an emoji in the picker adds it.
 * It is a hover affordance on desktop and always reachable from the keyboard.
 */
export function MessageReactions({ messageId }: { messageId: string }) {
  const [map, setMap] = useState<ReactionMap>({});
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMap(readReactions());
    const sync = () => setMap(readReactions());
    window.addEventListener("qube-reactions-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("qube-reactions-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const apply = useCallback(
    (emoji: string) => {
      const next = toggleReaction(map, messageId, emoji);
      setMap(next);
      writeReactions(next);
    },
    [map, messageId],
  );

  const mine = reactionsFor(map, messageId);

  return (
    <div className="flex flex-wrap items-center gap-1">
      {mine.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => apply(emoji)}
          aria-pressed
          aria-label={`Remove reaction ${emoji}`}
          className="inline-flex h-6 items-center gap-1 rounded-full border border-foreground/15 bg-foreground/5 px-1.5 text-[12px] leading-none transition-colors hover:bg-foreground/10"
        >
          <span>{emoji}</span>
        </button>
      ))}

      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Add a reaction"
          title="Add a reaction"
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground",
            open && "bg-foreground/6 text-foreground",
          )}
        >
          <SmilePlusIcon className="size-3.5" />
        </button>

        {open ? (
          <div
            role="menu"
            aria-label="Reactions"
            className="absolute bottom-7 left-0 z-30 flex items-center gap-0.5 rounded-full border border-border bg-popover px-1 py-1 shadow-lg"
          >
            {REACTION_EMOJI.map((emoji) => (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                onClick={() => {
                  apply(emoji);
                  setOpen(false);
                }}
                className="flex size-7 items-center justify-center rounded-full text-[15px] transition-colors hover:bg-foreground/8"
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Reads the id from the message scope, so call sites do not need it. */
export function ScopedMessageReactions() {
  const id = useAuiState((s) => s.message.id);
  if (!id) return null;
  return <MessageReactions messageId={id} />;
}
