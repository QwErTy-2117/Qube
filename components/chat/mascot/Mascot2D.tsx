"use client";

/**
 * Qube mascot — 2D SVG rebuild (OpenBot avatar interaction model).
 *
 * OpenBot's mascot reference (packages/brand bloub-avatar) defines the
 * interaction pattern we reuse: a small set of MOODS
 *   idle | working | waiting | failed | responded | connecting | asleep
 * that map to state + expression + motion intensity (bloub-avatar-motion.ts).
 * Qube keeps its OWN identity: the rounded-cube body ("the Qube") with the
 * exact original colours —
 *   body  #eef1f5   (original MascotMini meshPhysicalMaterial colour)
 *   eyes  #0a0b0e   (original eye material)
 *   glint #ffffff   (original specular glints)
 * — and a 2D flat rendering instead of the 3D mesh.
 *
 * The mascot is a single component usable at any size (sidebar logo, chat
 * presence, empty states, onboarding tour) with eye tracking, procedural
 * blinks, breathing squash, and one-shot animations from mascot-bus.
 */

import { useEffect, useMemo, useRef, useState, type FC } from "react";
import { subscribeMascot, type MascotOneshotKind } from "./mascot-bus";

export type MascotMood =
  | "idle"
  | "working"
  | "waiting"
  | "failed"
  | "responded"
  | "connecting"
  | "asleep";

/** OpenBot's mood → presentation mapping, adapted to the Qube shape. */
const MOODS: Record<
  MascotMood,
  { eyes: "open" | "closed" | "happy" | "sad" | "curious" | "sleepy"; rings: boolean; breathe: number }
> = {
  idle: { eyes: "open", rings: false, breathe: 0.012 },
  working: { eyes: "open", rings: true, breathe: 0.03 },
  waiting: { eyes: "curious", rings: false, breathe: 0 },
  failed: { eyes: "sad", rings: false, breathe: 0 },
  responded: { eyes: "happy", rings: false, breathe: 0 },
  connecting: { eyes: "open", rings: true, breathe: 0.02 },
  asleep: { eyes: "sleepy", rings: false, breathe: 0.02 },
};

// Original colours — never themed, never recoloured.
const BODY = "#eef1f5";
const BODY_SHADE = "#dde3ea";
const EYE = "#0a0b0e";
const GLINT = "#ffffff";

type OneShot =
  | { kind: MascotOneshotKind; start: number; dur: number };

const ONE_SHOT_DUR: Record<MascotOneshotKind, number> = {
  jump: 700,
  nod: 800,
  done: 1000,
  tool: 1100,
  browser: 1000,
  spin: 750,
  giggle: 600,
  drop: 900,
};

const easeOutBack = (p: number) => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
};

export interface Mascot2DProps {
  size?: number;
  mood?: MascotMood;
  /** Follow the pointer with the eyes (disable in the tiny sidebar logo). */
  trackPointer?: boolean;
  className?: string;
  /** Rendered as button (sidebar logo) — emits spin+jump on click. */
  onClick?: () => void;
  title?: string;
}

export const Mascot2D: FC<Mascot2DProps> = ({
  size = 24,
  mood = "idle",
  trackPointer = true,
  className,
  onClick,
  title,
}) => {
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(0);
  const [shot, setShot] = useState<OneShot | null>(null);
  const rafRef = useRef<number>(0);
  const blinkAtRef = useRef<number>(Date.now() + 2000);
  const reduceMotion = useMemo(() => {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }, []);

  const presentation = MOODS[mood] ?? MOODS.idle;

  // One-shot bus
  useEffect(() => {
    return subscribeMascot((kind) => {
      setShot({ kind, start: performance.now(), dur: ONE_SHOT_DUR[kind] });
    });
  }, []);

  // Click feedback when no handler is provided (spin, OpenBot-style playfulness)
  const handleClick = () => {
    setShot({ kind: "spin", start: performance.now(), dur: ONE_SHOT_DUR.spin });
    onClick?.();
  };

  // Animation loop: blink timing + one-shot progress + pointer tracking.
  useEffect(() => {
    const reduced = reduceMotion;
    const onPointer = (e: PointerEvent) => {
      if (!trackPointer || reduced) return;
      const host = hostRef.current;
      if (!host) return;
      const r = host.getBoundingClientRect();
      if (r.width === 0) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / 300));
      const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / 300));
      setLook((prev) =>
        Math.abs(prev.x - nx) < 0.02 && Math.abs(prev.y - ny) < 0.02 ? prev : { x: nx * 1.6, y: ny * 1.2 },
      );
    };
    if (trackPointer) window.addEventListener("pointermove", onPointer, { passive: true });

    const tick = (t: number) => {
      // Blink every 2.4–5s
      if (t >= blinkAtRef.current) {
        const p = (t - blinkAtRef.current) / 180;
        if (p >= 1) {
          blinkAtRef.current = t + 2400 + Math.random() * 2600;
          setBlink(0);
        } else {
          setBlink(Math.sin(Math.PI * p));
        }
      }
      if (shot) {
        if (t - shot.start > shot.dur) setShot(null);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      if (trackPointer) window.removeEventListener("pointermove", onPointer);
    };
  }, [shot, trackPointer, reduceMotion]);

  // Compute transform state for the current shot (pure fn of progress).
  const now = typeof performance !== "undefined" ? performance.now() : 0;
  let y = 0;
  let rot = 0;
  let squash = 0;
  let eyeSquint = 0;
  if (shot && !reduceMotion) {
    const p = Math.min(1, (now - shot.start) / shot.dur);
    const s = Math.sin(Math.PI * p);
    switch (shot.kind) {
      case "jump":
        y = -9 * 4 * p * (1 - p);
        squash = p < 0.4 ? 0.14 * s : -0.16 * s;
        eyeSquint = 0.8 * s;
        break;
      case "nod":
        rot = Math.sin(p * Math.PI * 2.5) * 4 * (1 - p);
        y = 1.5 * s;
        break;
      case "done":
        y = -5 * s;
        squash = 0.1 * s;
        eyeSquint = 0.5 * s;
        break;
      case "tool":
        rot = 3 * s;
        eyeSquint = 0.4 * s;
        break;
      case "browser":
        rot = 6 * s;
        break;
      case "spin":
        rot = 360 * easeOutBack(p);
        y = -3 * s;
        break;
      case "giggle":
        squash = 0.1 * s;
        eyeSquint = 0.9 * s;
        break;
      case "drop":
        y = p < 0.5 ? -6 * (1 - Math.pow(1 - p * 2, 2)) : 0;
        squash = p >= 0.5 ? 0.16 * Math.sin(Math.PI * (p - 0.5) * 2) : 0;
        break;
    }
  }

  const t = now / 1000;
  const breathe = reduceMotion ? 0 : presentation.breathe * Math.sin(t * 2.2);
  const scaleBody = 1 + breathe + squash;
  const scaleBodyXZ = 1 - breathe * 0.8 - squash * 0.55;
  const ringSpin = (t * 2) % 1;

  const eyeShiftX = mood === "waiting" ? 2 : look.x;
  const eyeShiftY = mood === "waiting" ? 1.5 : look.y;

  // Eye rendering per expression — original colours in every state.
  const eyes = presentation.eyes;
  const lid = eyes === "closed" || eyes === "sleepy" ? (eyes === "closed" ? 1 : 0.65) : blink;
  const eyeH = 7 * (1 - Math.max(blink, eyes === "closed" ? 1 : 0) * 0.92) * (1 - eyeSquint * 0.35);
  const isHappy = eyes === "happy";
  const isSad = eyes === "sad";

  return (
    <span
      ref={hostRef}
      className={className}
      style={{ display: "inline-flex", width: size, height: size, lineHeight: 0 }}
      title={title}
      aria-label={title ?? "Qube"}
      role={onClick ? "button" : undefined}
      onClick={handleClick}
      data-mascot=""
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        style={{ overflow: "visible", transform: `translateY(${y}px) rotate(${rot}deg)` }}
      >
        {/* Working rings (OpenBot's activity rings, recoloured to Qube's neutrals) */}
        {presentation.rings && (
          <>
            <circle
              cx="24"
              cy="24"
              r="20"
              stroke="#9aa6b2"
              strokeOpacity={0.7 - ringSpin * 0.5}
              strokeWidth="1.5"
              strokeDasharray="10 50"
              strokeLinecap="round"
              fill="none"
            />
            <circle
              cx="24"
              cy="24"
              r="20"
              stroke="#9aa6b2"
              strokeOpacity={0.2}
              strokeWidth="1.5"
              strokeDasharray="4 56"
              strokeDashoffset={-ringSpin * 60}
              strokeLinecap="round"
              fill="none"
            />
          </>
        )}
        <g transform={`translate(24 26) scale(${scaleBodyXZ} ${scaleBody}) translate(-24 -26)`}>
          {/* The Qube: rounded-cube silhouette (superellipse-ish rounded square) */}
          <path
            d="M10 12 C10 7.5 13.5 5 18 4.6 C21 4.3 24.5 4.2 27 4.6 C33 5.4 37 8 37.6 13 C38 16.5 38 27 37.6 31.5 C37 36.8 33.4 39.8 28 40.6 C24.8 41.1 20.6 41 17.4 40.5 C12.6 39.7 10.4 37 10 32.6 C9.6 28 9.6 16.2 10 12 Z"
            fill={BODY}
          />
          {/* Bottom shade for depth (flat 2D, no 3D shading) */}
          <path
            d="M10.6 33 C13 38.4 17.5 40.4 24 40.6 C30.5 40.8 34.8 38.6 37.3 33.4 C36 38 32.6 40.2 27.9 40.9 C24.9 41.35 20.7 41.28 17.5 40.8 C13.7 40.2 11.5 37.6 10.6 33 Z"
            fill={BODY_SHADE}
          />
          {/* Eyes — symmetric, seated on the front face */}
          <g transform={`translate(${eyeShiftX} ${eyeShiftY})`}>
            {isHappy ? (
              <>
                <path d="M15.4 22.6 q2.6 -3.4 5.2 0" stroke={EYE} strokeWidth="2.6" strokeLinecap="round" fill="none" />
                <path d="M27.4 22.6 q2.6 -3.4 5.2 0" stroke={EYE} strokeWidth="2.6" strokeLinecap="round" fill="none" />
              </>
            ) : isSad ? (
              <>
                <ellipse cx="18" cy="24.4" rx="2.6" ry={Math.max(1.6, eyeH / 2 + 0.6)} fill={EYE} />
                <ellipse cx="30" cy="24.4" rx="2.6" ry={Math.max(1.6, eyeH / 2 + 0.6)} fill={EYE} />
                <path d="M14.6 21.2 q3.4 -2.4 6.4 -0.6" stroke={EYE} strokeWidth="1.6" strokeLinecap="round" fill="none" />
                <path d="M26.8 20.6 q3 -1.8 6.4 0.4" stroke={EYE} strokeWidth="1.6" strokeLinecap="round" fill="none" />
              </>
            ) : eyes === "curious" ? (
              <>
                <ellipse cx="19.4" cy="23.4" rx="2.7" ry={Math.max(1.4, (eyeH * 1.15) / 2)} fill={EYE} />
                <ellipse cx="30.6" cy="22.6" rx="2.9" ry={Math.max(1.4, (eyeH * 1.25) / 2)} fill={EYE} />
                <circle cx="20.3" cy="21.9" r="0.8" fill={GLINT} />
                <circle cx="31.6" cy="21.1" r="0.8" fill={GLINT} />
              </>
            ) : eyes === "sleepy" ? (
              <>
                <path d="M14.8 23.6 q3.2 2.6 6.4 0" stroke={EYE} strokeWidth="2.4" strokeLinecap="round" fill="none" />
                <path d="M26.8 23.6 q3.2 2.6 6.4 0" stroke={EYE} strokeWidth="2.4" strokeLinecap="round" fill="none" />
                <circle cx="30.8" cy="27.4" r="1.5" fill={EYE} opacity="0.9" />
              </>
            ) : (
              <>
                <ellipse cx="18" cy="23.6" rx="2.7" ry={Math.max(0.9, eyeH / 2)} fill={EYE} />
                <ellipse cx="30" cy="23.6" rx="2.7" ry={Math.max(0.9, eyeH / 2)} fill={EYE} />
                <circle cx="18.9" cy="21.9" r="0.9" fill={GLINT} opacity={1 - blink} />
                <circle cx="30.9" cy="21.9" r="0.9" fill={GLINT} opacity={1 - blink} />
              </>
            )}
          </g>
        </g>
      </svg>
    </span>
  );
};
