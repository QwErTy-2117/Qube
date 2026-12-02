"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";

import { QubeMascot } from "@/components/mascot/qube-mascot";
import { cn } from "@/lib/utils";

/**
 * The blue-label tour.
 *
 * After first run, five small blue labels point at the parts of the shell that
 * matter — the mascot, the conversation, goals, the model picker and settings.
 * Each label carries a jumping mascot, so the tour reads as the same character
 * showing you around rather than a modal with a checklist.
 *
 * Targets are found by `data-tour` attribute; a step whose target is not on
 * screen falls back to a centred label instead of pointing at nothing.
 */

const TOUR_KEY = "qube-tour-completed";

interface Stop {
  target: string;
  title: string;
  body: string;
  placement: "right" | "top" | "bottom";
}

const STOPS: Stop[] = [
  {
    target: "sidebar",
    title: "This is home",
    body: "The mascot always brings you back to the conversation. Apps, Schedule, Goals and Vault live below it.",
    placement: "right",
  },
  {
    target: "composer",
    title: "Say what you want done",
    body: "One conversation. Qube works in the background and only speaks up when there is something to tell you.",
    placement: "top",
  },
  {
    target: "goals",
    title: "Goals live here",
    body: "Qube breaks what you asked for into steps and keeps them here, so you can see progress without asking.",
    placement: "bottom",
  },
  {
    target: "model",
    title: "Change the brain",
    body: "Pick a different model for this conversation at any time. Providers are managed in Settings.",
    placement: "bottom",
  },
  {
    target: "settings",
    title: "Everything else",
    body: "Notifications, voice, providers and the people Qube works with are in Settings.",
    placement: "right",
  },
];

const PAD = 6;

export function Tour({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const stop = STOPS[index];

  const measure = useCallback(() => {
    const target = document.querySelector<HTMLElement>(`[data-tour="${stop.target}"]`);
    if (!target) {
      setRect(null);
      return;
    }
    const box = target.getBoundingClientRect();
    setRect({ top: box.top, left: box.left, width: box.width, height: box.height });
  }, [stop.target]);

  useLayoutEffect(() => {
    measure();
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(TOUR_KEY, "true");
    } catch {}
    onDone();
  }, [onDone]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
      if (event.key === "ArrowRight" || event.key === "Enter") {
        setIndex((value) => (value + 1 >= STOPS.length ? (finish(), value) : value + 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish]);

  const position = rect
    ? labelPosition(rect, stop.placement)
    : { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };

  return (
    <div className="fixed inset-0 z-[190]" role="dialog" aria-label="A quick tour of Qube">
      {/* Scrim with a hole over the current target. */}
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-xl ring-2 ring-[#2f7cf6] transition-all duration-200"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgba(8, 10, 12, 0.55)",
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/55" />
      )}

      <div className="absolute z-[191] w-[268px]" style={position as React.CSSProperties}>
        <div className="mb-1 flex justify-center">
          <span className="motion-safe:animate-[qube-tour-hop_1.4s_ease-in-out_infinite]">
            <QubeMascot size={40} mood="happy" />
          </span>
        </div>
        <div className="rounded-xl bg-[#2f7cf6] p-3 text-white shadow-[0_12px_36px_-12px_rgba(0,0,0,0.5)]">
          <p className="text-[12.5px] font-semibold leading-tight">{stop.title}</p>
          <p className="mt-1 text-[11.5px] leading-snug text-white/85">{stop.body}</p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1" aria-hidden>
              {STOPS.map((entry, i) => (
                <span
                  key={entry.target}
                  className={cn("h-1 rounded-full transition-all", i === index ? "w-4 bg-white" : "w-1 bg-white/40")}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={finish}
                className="rounded-md px-1.5 py-1 text-[11px] text-white/75 transition-colors hover:bg-white/15 hover:text-white"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={() => (index + 1 >= STOPS.length ? finish() : setIndex(index + 1))}
                className="rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-[#1b3f7a] transition-colors hover:bg-white/90"
              >
                {index + 1 >= STOPS.length ? "Done" : "Next"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes qube-tour-hop { 0%,100% { transform: translateY(0) } 45% { transform: translateY(-6px) } }
        @media (prefers-reduced-motion: reduce) {
          .motion-safe\\:animate-\\[qube-tour-hop_1\\.4s_ease-in-out_infinite\\] { animation: none }
        }
      `}</style>
    </div>
  );
}

function labelPosition(
  rect: { top: number; left: number; width: number; height: number },
  placement: Stop["placement"],
): React.CSSProperties {
  const width = 268;
  const gap = 14;
  if (placement === "right") {
    return { top: rect.top + rect.height / 2 - 70, left: rect.left + rect.width + gap };
  }
  if (placement === "top") {
    return { top: Math.max(12, rect.top - 150), left: rect.left + rect.width / 2 - width / 2 };
  }
  return { top: rect.top + rect.height + gap, left: rect.left + rect.width / 2 - width / 2 };
}

export const TOUR_STORAGE_KEY = TOUR_KEY;
