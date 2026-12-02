"use client";

import { useEffect, useRef, useState } from "react";

import { subscribeMascot, type MascotOneshotKind } from "@/components/chat/mascot/mascot-bus";
import { cn } from "@/lib/utils";

/**
 * The Qube mascot, drawn in 2D.
 *
 * One rounded-cube body with two tall eyes, the way the mark has always looked,
 * but as inline SVG so it can hold a mood: idle and attentive sit still and
 * blink, thinking shows a squint with three dots, working bobs faster with
 * narrowed eyes, and happy turns the eyes into arcs. One-shot reactions from the
 * mascot bus (jump, spin, nod, giggle…) are CSS keyframes on the same body, so
 * nothing pulls in a 3D renderer for a 28px mark.
 *
 * Motion is opt-out: with `prefers-reduced-motion`, or when `animate` is false,
 * the mascot simply is.
 */

export type MascotMood = "idle" | "attentive" | "thinking" | "working" | "happy";

export function QubeMascot({
  size = 32,
  mood = "idle",
  animate = true,
  className,
}: {
  size?: number;
  mood?: MascotMood;
  animate?: boolean;
  className?: string;
}) {
  const [oneshot, setOneshot] = useState<MascotOneshotKind | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!animate) return;
    return subscribeMascot((kind) => {
      setOneshot(kind);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setOneshot(null), kind === "spin" ? 620 : 480);
    });
  }, [animate]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const happy = mood === "happy";
  const thinking = mood === "thinking";
  const working = mood === "working";
  const eyeHeight = working ? 5.4 : happy ? 3.4 : 8.2;

  return (
    <span
      className={cn("q-mascot inline-flex shrink-0 items-center justify-center", className)}
      data-mood={mood}
      data-animate={animate ? "true" : "false"}
      data-oneshot={oneshot ?? undefined}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 64 64" width={size} height={size} role="presentation">
        <defs>
          <linearGradient id="qube-body" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0%" stopColor="#2b302d" />
            <stop offset="100%" stopColor="#151917" />
          </linearGradient>
          <radialGradient id="qube-gloss" cx="0.3" cy="0.18" r="0.55">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>

        <ellipse className="q-mascot-shadow" cx="32" cy="58.5" rx="17" ry="3.2" fill="currentColor" opacity="0.14" />

        <g className="q-mascot-body">
          <rect x="7" y="9.5" width="50" height="45" rx="15.5" fill="url(#qube-body)" />
          <rect x="7" y="9.5" width="50" height="45" rx="15.5" fill="url(#qube-gloss)" />
          <rect
            x="7.6"
            y="10.1"
            width="48.8"
            height="43.8"
            rx="15"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.1"
            strokeWidth="1.2"
          />

          {/* Eyes */}
          {happy ? (
            <>
              <path className="q-eye" d="M19.6 27.4c1.9-2.6 4.6-2.6 6.5 0" fill="none" stroke="#f6f7f4" strokeWidth="2.6" strokeLinecap="round" />
              <path className="q-eye" d="M37.9 27.4c1.9-2.6 4.6-2.6 6.5 0" fill="none" stroke="#f6f7f4" strokeWidth="2.6" strokeLinecap="round" />
            </>
          ) : (
            <>
              <g className="q-eye q-eye-left">
                <rect x="20.2" y={26.6 - eyeHeight / 2} width="5.2" height={eyeHeight} rx="2.6" fill="#f6f7f4" />
                <circle cx="21.6" cy={26.6 - eyeHeight / 2 + 2.2} r="0.95" fill="#0f1211" opacity="0.55" />
              </g>
              <g className="q-eye q-eye-right">
                <rect
                  x="38.6"
                  y={26.6 - (thinking ? 2.2 : eyeHeight) / 2}
                  width="5.2"
                  height={thinking ? 2.2 : eyeHeight}
                  rx={thinking ? 1.1 : 2.6}
                  fill="#f6f7f4"
                />
                {!thinking ? <circle cx="40" cy={26.6 - eyeHeight / 2 + 2.2} r="0.95" fill="#0f1211" opacity="0.55" /> : null}
              </g>
            </>
          )}

          {/* Thinking: three dots drifting above the brow */}
          {thinking ? (
            <g className="q-mascot-thought" fill="#f6f7f4" opacity="0.5">
              <circle cx="30" cy="5.5" r="1.35" />
              <circle cx="36" cy="5.5" r="1.35" />
              <circle cx="42" cy="5.5" r="1.35" />
            </g>
          ) : null}
        </g>

        <style>{`
          .q-mascot .q-mascot-body { transform-box: fill-box; transform-origin: center bottom; }
          .q-mascot[data-animate="true"] .q-mascot-body { animation: q-mascot-bob 3.6s ease-in-out infinite; }
          .q-mascot[data-animate="true"][data-mood="working"] .q-mascot-body { animation-duration: 1.5s; }
          .q-mascot[data-animate="true"][data-mood="thinking"] .q-mascot-body { animation-duration: 4.4s; }
          .q-mascot[data-animate="true"] .q-eye { transform-box: fill-box; transform-origin: center; animation: q-mascot-blink 5.2s ease-in-out infinite; }
          .q-mascot[data-animate="true"] .q-mascot-thought circle { animation: q-mascot-dot 1.4s ease-in-out infinite; }
          .q-mascot[data-animate="true"] .q-mascot-thought circle:nth-child(2) { animation-delay: .16s; }
          .q-mascot[data-animate="true"] .q-mascot-thought circle:nth-child(3) { animation-delay: .32s; }
          .q-mascot[data-animate="true"] .q-mascot-shadow { animation: q-mascot-shadow 3.6s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }

          .q-mascot[data-animate="true"][data-oneshot="jump"] .q-mascot-body,
          .q-mascot[data-animate="true"][data-oneshot="hop"] .q-mascot-body { animation: q-mascot-hop 460ms cubic-bezier(.2,.9,.3,1.15) 1; }
          .q-mascot[data-animate="true"][data-oneshot="spin"] .q-mascot-body { animation: q-mascot-spin 600ms ease-in-out 1; }
          .q-mascot[data-animate="true"][data-oneshot="nod"] .q-mascot-body { animation: q-mascot-nod 420ms ease-in-out 1; }
          .q-mascot[data-animate="true"][data-oneshot="giggle"] .q-mascot-body { animation: q-mascot-giggle 460ms ease-in-out 1; }
          .q-mascot[data-animate="true"][data-oneshot="tool"] .q-mascot-body { animation: q-mascot-lean 460ms ease-in-out 1; }
          .q-mascot[data-animate="true"][data-oneshot="browser"] .q-mascot-body { animation: q-mascot-look 520ms ease-in-out 1; }
          .q-mascot[data-animate="true"][data-oneshot="done"] .q-mascot-body { animation: q-mascot-hop 460ms cubic-bezier(.2,.9,.3,1.15) 1; }

          @keyframes q-mascot-bob {
            0%, 100% { transform: translateY(0) scale(1, 1); }
            50% { transform: translateY(-1.6px) scale(1.012, 0.99); }
          }
          @keyframes q-mascot-shadow {
            0%, 100% { opacity: .14; transform: scaleX(1); }
            50% { opacity: .09; transform: scaleX(.92); }
          }
          @keyframes q-mascot-blink {
            0%, 92%, 100% { transform: scaleY(1); }
            94% { transform: scaleY(.12); }
          }
          @keyframes q-mascot-dot {
            0%, 100% { opacity: .25; transform: translateY(0); }
            40% { opacity: .8; transform: translateY(-1.2px); }
          }
          @keyframes q-mascot-hop {
            0% { transform: translateY(0) scale(1, 1); }
            35% { transform: translateY(-7px) scale(.98, 1.03); }
            70% { transform: translateY(0) scale(1.03, .96); }
            100% { transform: translateY(0) scale(1, 1); }
          }
          @keyframes q-mascot-spin {
            0% { transform: scaleX(1); }
            50% { transform: scaleX(.12); }
            100% { transform: scaleX(1); }
          }
          @keyframes q-mascot-nod {
            0%, 100% { transform: rotate(0); }
            40% { transform: rotate(-4deg); }
          }
          @keyframes q-mascot-giggle {
            0%, 100% { transform: translateX(0) rotate(0); }
            25% { transform: translateX(-1.5px) rotate(-2deg); }
            75% { transform: translateX(1.5px) rotate(2deg); }
          }
          @keyframes q-mascot-lean {
            0%, 100% { transform: skewX(0); }
            50% { transform: skewX(-4deg); }
          }
          @keyframes q-mascot-look {
            0%, 100% { transform: translateX(0); }
            45% { transform: translateX(2.5px); }
          }
          @media (prefers-reduced-motion: reduce) {
            .q-mascot[data-animate="true"] .q-mascot-body,
            .q-mascot[data-animate="true"] .q-eye,
            .q-mascot[data-animate="true"] .q-mascot-thought circle,
            .q-mascot[data-animate="true"] .q-mascot-shadow { animation: none !important; }
          }
        `}</style>
      </svg>
    </span>
  );
}
