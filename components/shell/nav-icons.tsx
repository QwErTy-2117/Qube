"use client";

/**
 * Compact sidebar icons — one consistent icon library (lucide-react, the
 * same library OpenBot's sidebar uses via lucide-solid) with small hover
 * animations layered on top. The Qube mascot is the only custom icon.
 *
 * Each animation preserves the original icon's geometry: elements move,
 * rise, or rotate without restyling the glyph.
 */

import { useState, type FC } from "react";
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
  const [drawn, setDrawn] = useState(false);
  return (
    <span
      className="flex size-5 items-center justify-center"
      onMouseEnter={() => setDrawn(true)}
      onMouseLeave={() => setDrawn(false)}
    >
      <span className={`relative flex size-5 items-center justify-center ${drawn ? "-rotate-2" : ""} ${hoverTransition}`}>
        <ListTodo
          className={`size-5 ${active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}
          strokeWidth={2}
        />
        {/* The three checklist strokes "written" over the icon body */}
        <svg viewBox="0 0 20 20" className="pointer-events-none absolute inset-0 size-5 overflow-visible">
          <g style={{ transform: drawn ? "scaleX(1)" : "scaleX(0)", transition: "transform 160ms ease-out 30ms", transformOrigin: "4px 6.5px" }}>
            <path d="M4 6.5 L7.4 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
          <g style={{ transform: drawn ? "scaleX(1)" : "scaleX(0)", transition: "transform 160ms ease-out 130ms", transformOrigin: "4px 10px" }}>
            <path d="M4 10 L7.4 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
          <g style={{ transform: drawn ? "scaleX(1)" : "scaleX(0)", transition: "transform 160ms ease-out 230ms", transformOrigin: "4px 13.5px" }}>
            <path d="M4 13.5 L7.4 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
        </svg>
      </span>
    </span>
  );
};

/** Vault — vault door icon that opens on hover with the dial rotating. */
export const VaultNavIcon: FC<{ active?: boolean }> = ({ active }) => {
  const [hover, setHover] = useState(false);
  return (
    <span
      className="flex size-5 items-center justify-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <VaultIcon
        className={`size-5 ${hoverTransition} ${hover ? "rotate-90" : ""} ${
          active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
        }`}
        strokeWidth={2}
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
