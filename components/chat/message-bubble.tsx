"use client";

import { useAuiState } from "@assistant-ui/react";
import { QubeMascot } from "@/components/mascot/qube-mascot";
import { cn } from "@/lib/utils";

/**
 * Message bubbles and the agent's gutter.
 *
 * The proportions follow the reference chat: a 32px author column that holds
 * the Qube mascot next to the agent's bubbles, an 18px bubble radius, and a
 * 720px maximum bubble width. The user has no avatar — their bubbles sit at the
 * right edge of the same column.
 *
 * The working state is deliberately minimal: while Qube is between tool calls
 * and has not written anything yet, the transcript shows one ordinary bubble
 * with three dots. It is not a card, has no steps, and cannot be opened.
 */

/** The author column: the mascot, bottom-aligned with the bubble it labels. */
export function AgentGutter({ className }: { className?: string }) {
  // The mascot beside the bubbles is not decoration: it holds the agent's
  // current state, so the face reads as working while a turn is running.
  const running = useAuiState((s) => s.thread.isRunning);
  return (
    <div aria-hidden className={cn("mb-6 flex w-8 shrink-0 items-end justify-center", className)}>
      <QubeMascot size={32} mood={running ? "working" : "attentive"} />
    </div>
  );
}

/** Shared bubble shell so the typing bubble matches a real message exactly. */
export const BUBBLE =
  "rounded-[18px] border border-border/45 bg-muted/55 px-3.5 py-2.5 text-[15px] leading-[1.55] wrap-break-word";

export function AssistantBubble({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="flex w-full items-end gap-2">
      <AgentGutter />
      <div className={cn("min-w-0 max-w-[min(100%,720px)]", BUBBLE, className)}>{children}</div>
    </div>
  );
}

/**
 * Three dots in a normal bubble. Same family, same padding, same radius as an
 * assistant message — nothing to expand, nothing to read.
 */
export function TypingBubble() {
  return (
    <div
      data-slot="qube-typing-bubble"
      className="flex w-full items-end gap-2"
      role="status"
      aria-label="Qube is working"
    >
      <AgentGutter />
      <div className={cn("min-w-0", BUBBLE, "py-3")} aria-hidden>
        <span className="qube-typing-dots inline-flex items-center gap-1.5">
          <span />
          <span />
          <span />
        </span>
      </div>
      <style>{`
        .qube-typing-dots > span {
          width: 6px;
          height: 6px;
          border-radius: 9999px;
          background: currentColor;
          opacity: 0.35;
          animation: qube-typing 1.15s ease-in-out infinite;
        }
        .qube-typing-dots > span:nth-child(2) { animation-delay: 0.16s; }
        .qube-typing-dots > span:nth-child(3) { animation-delay: 0.32s; }
        @keyframes qube-typing {
          0%, 60%, 100% { opacity: 0.3; transform: translateY(0); }
          30% { opacity: 0.9; transform: translateY(-2.5px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .qube-typing-dots > span { animation: none; opacity: 0.5; }
        }
      `}</style>
    </div>
  );
}

/**
 * Shows the typing bubble only while the turn is running and the assistant has
 * not produced visible text yet. Once words stream in, the dots step aside: the
 * answer itself is the progress.
 */
export function WorkingBubble() {
  const running = useAuiState((s) => s.thread.isRunning);
  const hasText = useAuiState((s) => {
    const messages = s.thread.messages;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return false;
    const parts = (((last as any).content ?? (last as any).parts ?? []) as any[]) || [];
    return parts.some((part) => part?.type === "text" && typeof part.text === "string" && part.text.trim().length > 0);
  });

  if (!running || hasText) return null;
  return <TypingBubble />;
}
