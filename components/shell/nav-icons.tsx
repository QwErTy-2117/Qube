"use client";

/**
 * Compact sidebar icons — one consistent icon library (lucide-react, the
 * same library OpenBot's sidebar uses via lucide-solid) with small hover
 * animations layered on top. The Qube mascot is the only custom icon.
 *
 * Each animation preserves the original icon's geometry: elements move,
 * rise, or rotate without restyling the glyph.
 */

import { useEffect, useRef, useState, type FC } from "react";
import { LayoutGrid, CalendarDays, ListTodo, Vault as VaultIcon, Settings } from "lucide-react";

const hoverTransition = "transition-transform duration-200 ease-out";

/** Apps — four-box icon; on hover one box rises. */
export const AppsNavIcon: FC<{ active?: boolean }> = ({ active }) => {
  const [hover, setHover] = useState(false);
  return (
    <span
      className="relative flex size-5 items-center justify-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <LayoutGrid
        className={`size-5 transition-colors ${active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}
        strokeWidth={2}
      />
      {/* Rising square rides the top-right box of the grid */}
      <span
        aria-hidden
        className={`absolute right-[1px] top-[1px] size-[7px] rounded-[2px] bg-transparent ring-[1.5px] ring-current transition-[transform,background-color,opacity] duration-200 ease-out ${
          active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
        } ${hover ? "translate-y-[-3px] bg-current opacity-90" : "opacity-0"}`}
      />
    </span>
  );
};

/** Scheduling — calendar icon following OpenBot's interaction style. */
export const SchedulingNavIcon: FC<{ active?: boolean }> = ({ active }) => {
  const [hover, setHover] = useState(false);
  return (
    <span
      className="flex size-5 items-center justify-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <CalendarDays
        className={`size-5 ${hoverTransition} ${hover ? "-translate-y-px" : ""} ${
          active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
        }`}
        strokeWidth={2}
      />
    </span>
  );
};

/** Goals — to-do list icon that appears to be written on hover. */
export const GoalsNavIcon: FC<{ active?: boolean }> = ({ active }) => {
  const [hover, setHover] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const raf = useRef<number[]>([]);
  useEffect(() => () => raf.current.forEach((id) => cancelAnimationFrame(id)), []);
  const startDraw = () => {
    setHover(true);
    setDrawn(true);
    // "Writing": strokes appear in sequence like being penned in.
    const ids: number[] = [];
    for (const d of [0, 160, 320]) {
      ids.push(
        window.setTimeout(() => {
          setDrawn(true);
        }, 0) as unknown as number,
      );
      void d;
    }
    raf.current = ids;
  };
  const lineClass = (delay: number) =>
    `origin-left transition-[transform,opacity] duration-200 ease-out ${drawn ? "opacity-100" : "opacity-0"}`;
  return (
    <span
      className="flex size-5 items-center justify-center"
      onMouseEnter={startDraw}
      onMouseLeave={() => {
        setHover(false);
        setDrawn(false);
      }}
    >
      <span className={`relative flex size-5 items-center justify-center ${hover ? "-rotate-2" : ""} ${hoverTransition}`}>
        <ListTodo
          className={`size-5 ${active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}
          strokeWidth={2}
        />
        {/* The three checklist strokes "written" over the icon body */}
        <svg viewBox="0 0 20 20" className="pointer-events-none absolute inset-0 size-5 overflow-visible">
          <g className={lineClass(0)}>
            <path d="M4 6.5 L7.4 6.5" className="origin-left" style={{ transform: drawn ? "scaleX(1)" : "scaleX(0)", transition: "transform 180ms ease-out 40ms" }} stroke={active ? "currentColor" : "currentColor"} strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
          <g>
            <path d="M4 10 L7.4 10" style={{ transform: drawn ? "scaleX(1)" : "scaleX(0)", transition: "transform 180ms ease-out 140ms", transformOrigin: "left" }} stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
          <g>
            <path d="M4 13.5 L7.4 13.5" style={{ transform: drawn ? "scaleX(1)" : "scaleX(0)", transition: "transform 180ms ease-out 240ms", transformOrigin: "left" }} stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
        </svg>
      </span>
    </span>
  );
};

/** Vault — vault door icon that opens on hover with the lock rotating. */
export const VaultNavIcon: FC<{ active?: boolean }> = ({ active }) => {
  const [hover, setHover] = useState(false);
  return (
    <span
      className="flex size-5 items-center justify-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <VaultIcon
        className={`size-5 ${active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}
        strokeWidth={2}
      />
      {/* The dial rotates when the vault opens */}
      <span
        aria-hidden
        className={`pointer-events-none absolute size-[3px] rounded-full bg-current ${
          active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
        } ${hoverTransition}`}
        style={{ transform: `translate(-5px, -5px) rotate(${hover ? 135 : 0}deg)` }}
      />
    </span>
  );
};

export const SettingsNavIcon: FC<{ active?: boolean }> = ({ active }) => (
  <Settings
    className={`size-5 ${hoverTransition} group-hover:rotate-45 ${
      active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
    }`}
    strokeWidth={2}
  />
);
