"use client";

import { useAui } from "@assistant-ui/react";

import { QubeMascot } from "@/components/mascot/qube-mascot";

const STARTERS = [
  "Plan my week around the deadlines I have",
  "Sort out my downloads folder",
  "Draft a reply to the last email from my landlord",
] as const;

/**
 * The empty conversation. One mascot, one line about what Qube is, and three
 * things worth asking for — no menus, no feature list. Proposals fill the
 * composer instead of sending, so the first message is still the user's.
 */
export function ChatEmptyState() {
  const aui = useAui();

  const propose = (text: string) => {
    try {
      aui.composer().setText(text);
      document.querySelector<HTMLElement>("[data-slot='aui_composer-shell'] [contenteditable='true']")?.focus();
    } catch {}
  };

  return (
    <div className="mx-auto flex w-full max-w-(--thread-max-width) flex-col items-center px-4 text-center">
      <div className="mb-3 motion-safe:animate-[qube-empty-float_4.2s_ease-in-out_infinite]">
        <QubeMascot size={92} mood="happy" />
      </div>
      <h1 className="text-[26px] font-semibold leading-tight tracking-tight">Ready when you are.</h1>
      <p className="mt-1 text-[26px] leading-tight tracking-tight text-muted-foreground">
        Ask for a result —{" "}
        <span className="font-[Caveat] text-[30px] text-foreground/80">Qube does the work</span>
      </p>
      <p className="mt-4 max-w-[420px] text-[13px] leading-relaxed text-muted-foreground">
        Say what you want done. Qube keeps working on it in the background and only speaks up when there is something
        worth telling you.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {STARTERS.map((starter) => (
          <button
            key={starter}
            type="button"
            onClick={() => propose(starter)}
            className="rounded-full border border-border/70 bg-background px-3 py-1.5 text-[12.5px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
          >
            {starter}
          </button>
        ))}
      </div>

      <style>{`
        @keyframes qube-empty-float {
          0%, 100% { transform: translateY(0) }
          50% { transform: translateY(-7px) }
        }
        @media (prefers-reduced-motion: reduce) {
          .motion-safe\\:animate-\\[qube-empty-float_4\\.2s_ease-in-out_infinite\\] { animation: none }
        }
      `}</style>
    </div>
  );
}
