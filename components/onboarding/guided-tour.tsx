"use client";

/**
 * Guided tour — modern blue labels (OpenBot's tour style).
 *
 * Short labels, one sentence at most, anchored to real UI landmarks. The
 * Qube mascot sits ABOVE each label and jumps as the user moves through the
 * tour. Original mascot colours are preserved (Mascot2D is colour-locked).
 */

import { useEffect, useState, type FC } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Mascot2D } from "@/components/chat/mascot/Mascot2D";
import { emitMascot } from "@/components/chat/mascot/mascot-bus";

type TourStep = {
  /** CSS selector of the element to highlight. */
  target: string;
  title: string;
  hint: string;
};

const STEPS: TourStep[] = [
  {
    target: "[data-tour='chat']",
    title: "Main Chat",
    hint: "One continuous conversation — Qube stays with you here.",
  },
  {
    target: "[data-tour='apps']",
    title: "Apps",
    hint: "Connect the services Qube can use for you.",
  },
  {
    target: "[data-tour='scheduling']",
    title: "Scheduling",
    hint: "Decide WHEN Qube should work on something.",
  },
  {
    target: "[data-tour='goals']",
    title: "Goals",
    hint: "Describe WHAT you want achieved — Qube handles the tasks.",
  },
  {
    target: "[data-tour='vault']",
    title: "Vault",
    hint: "Saved details Qube keeps safe for reuse.",
  },
  {
    target: "[data-tour='settings']",
    title: "Settings",
    hint: "Providers, personality and behaviour live here.",
  },
];

function rectFor(selector: string): DOMRect | null {
  try {
    return document.querySelector(selector)?.getBoundingClientRect() ?? null;
  } catch {
    return null;
  }
}

function labelPosition(r: DOMRect): { left: number; top: number } {
  const labelW = 232;
  const margin = 10;
  // Prefer right of the rail; flip into view when near the edge.
  let left = r.right + margin;
  let top = r.top + r.height / 2 - 28;
  if (left + labelW > window.innerWidth - 8) left = Math.max(8, r.left - labelW - margin);
  top = Math.max(8, Math.min(top, window.innerHeight - 140));
  return { left, top };
}

export function startGuidedTour() {
  try {
    localStorage.setItem("qube-tour-done", "false");
    window.dispatchEvent(new CustomEvent("qube-tour-start"));
  } catch {}
}

export const GuidedTour: FC = () => {
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const onStart = () => {
      setActive(true);
      setIndex(0);
    };
    const onReplay = () => {
      setActive(true);
      setIndex(0);
    };
    window.addEventListener("qube-tour-start", onStart as EventListener);
    window.addEventListener("qube-tour-replay", onReplay as EventListener);
    return () => {
      window.removeEventListener("qube-tour-start", onStart as EventListener);
      window.removeEventListener("qube-tour-replay", onReplay as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const measure = () => setRect(rectFor(STEPS[index].target));
    // Wait a beat for route transitions when a step switches pages.
    const t = setTimeout(measure, 80);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [active, index]);

  const finish = () => {
    setActive(false);
    try {
      localStorage.setItem("qube-tour-done", "true");
    } catch {}
    emitMascot("done");
  };

  const next = () => {
    emitMascot("jump");
    if (index < STEPS.length - 1) setIndex((i) => i + 1);
    else finish();
  };

  if (!mounted || !active) return null;

  const step = STEPS[index];
  const pos = rect ? labelPosition(rect) : { left: 64, top: 80 };

  return createPortal(
    <div className="fixed inset-0 z-[var(--qube-layer-dialog,100)]" role="dialog" aria-label="Guided tour">
      {/* Dim backdrop with a punched hole over the target */}
      <motion.div
        className="absolute inset-0 bg-black/45"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={next}
        style={
          rect
            ? {
                clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${Math.max(0, rect.left - 6)}px ${Math.max(0, rect.top - 6)}px, ${Math.max(0, rect.left - 6)}px ${rect.bottom + 6}px, ${rect.right + 6}px ${rect.bottom + 6}px, ${rect.right + 6}px ${Math.max(0, rect.top - 6)}px, ${Math.max(0, rect.left - 6)}px ${Math.max(0, rect.top - 6)}px)`,
              }
            : undefined
        }
      />
      {/* Blue label + mascot above it */}
      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ duration: 0.16 }}
          className="absolute flex flex-col items-center gap-1.5"
          style={{ left: pos.left, top: pos.top }}
        >
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ repeat: Infinity, duration: 0.9, ease: "easeInOut" }}
          >
            <Mascot2D size={44} mood="idle" trackPointer={false} />
          </motion.div>
          <div className="w-58 max-w-58 rounded-[var(--openbot-radius-card)] bg-[var(--qube-tour-label)] px-4 py-3 text-white shadow-[0_8px_24px_rgba(0,0,0,0.25)]" style={{ width: 232 }}>
            <p className="text-sm font-semibold leading-tight">{step.title}</p>
            <p className="mt-0.5 text-xs leading-snug text-white/85">{step.hint}</p>
            <div className="mt-2.5 flex items-center justify-between">
              <span className="text-[10px] font-medium text-white/70">
                {index + 1}/{STEPS.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={finish}
                  className="rounded-full px-2 py-1 text-[11px] font-medium text-white/80 transition hover:bg-white/15 hover:text-white"
                >
                  Skip
                </button>
                <button
                  onClick={next}
                  className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/30"
                >
                  {index === STEPS.length - 1 ? "Done" : "Next"}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>,
    document.body,
  );
};
