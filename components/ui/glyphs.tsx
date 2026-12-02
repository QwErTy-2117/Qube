"use client";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowLeft01FreeIcons,
  Calendar01FreeIcons,
  CheckListFreeIcons,
  GridFreeIcons,
  Home01FreeIcons,
  Settings01FreeIcons,
  SquareLock01FreeIcons,
} from "@hugeicons/core-free-icons";

import { cn } from "@/lib/utils";

/**
 * The app's icon set.
 *
 * Qube used lucide for interface glyphs and LobeHub for provider marks. The
 * reference uses Hugeicons (free set) for interface glyphs, and it is the
 * better fit for the new shell: one module, one stroke weight, and a name for
 * every row. Provider *brand* marks stay LobeHub — the reference uses maker
 * logos there too.
 *
 * Components carry their glyph, so a caller never imports an icon package to
 * render a row. Swap a glyph in one place and every surface follows.
 */

type GlyphProps = {
  className?: string;
  /** Pixel size; defaults to 18, the row glyph size in the sidebar. */
  size?: number;
  strokeWidth?: number;
};

function Glyph({
  icon,
  className,
  size = 18,
  strokeWidth = 1.6,
}: GlyphProps & { icon: IconSvgElement }) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      strokeWidth={strokeWidth}
      color="currentColor"
      className={cn("shrink-0", className)}
      aria-hidden
    />
  );
}

/** Apps — a grid of four boxes. */
export function AppsGlyph(props: GlyphProps) {
  return <Glyph icon={GridFreeIcons} {...props} />;
}

/** Schedule — a calendar. */
export function ScheduleGlyph(props: GlyphProps) {
  return <Glyph icon={Calendar01FreeIcons} {...props} />;
}

/** Goals — a checklist. */
export function GoalsGlyph(props: GlyphProps) {
  return <Glyph icon={CheckListFreeIcons} {...props} />;
}

/** Vault — a padlock. */
export function VaultGlyph(props: GlyphProps) {
  return <Glyph icon={SquareLock01FreeIcons} {...props} />;
}

/** Settings. */
export function SettingsGlyph(props: GlyphProps) {
  return <Glyph icon={Settings01FreeIcons} {...props} />;
}

/** The conversation. */
export function ChatGlyph(props: GlyphProps) {
  return <Glyph icon={Home01FreeIcons} {...props} />;
}

/** Back. */
export function BackGlyph(props: GlyphProps) {
  return <Glyph icon={ArrowLeft01FreeIcons} {...props} />;
}