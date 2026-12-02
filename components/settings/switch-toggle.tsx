"use client";

/**
 * Shared switch — OpenBot's switch geometry (36×20, 16px thumb) with the
 * accent colour. Extracted from the settings dialog so every redesigned
 * surface uses one switch implementation.
 */

import { Switch } from "radix-ui";
import { cn } from "@/lib/utils";

export function SwitchToggle({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (v: boolean) => void }) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      className={cn(
        "peer inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
        "h-5 w-9",
        checked ? "bg-[var(--qube-accent)]" : "bg-[var(--openbot-bg-control-active)] ring-1 ring-[var(--qube-border)]",
      )}
    >
      <Switch.Thumb
        className={cn(
          "pointer-events-none block size-4 rounded-full bg-white shadow-sm ring-0 transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-[2px]",
        )}
      />
    </Switch.Root>
  );
}
