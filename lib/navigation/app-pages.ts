/**
 * The app's pages. Qube has one conversation and a handful of places to manage
 * what the assistant works with; everything here is a real route, never a
 * popup. Settings is intentionally absent until its page lands — it still uses
 * the existing dialog, which is workstream G.
 */

export type AppPageId = "chat" | "apps" | "providers" | "schedule" | "goals" | "vault" | "settings";

/** The pages that appear as rows in the sidebar, in order. */
export type AppNavId = Exclude<AppPageId, "chat" | "settings">;

export interface AppNavEntry {
  id: AppNavId;
  label: string;
  href: string;
  /** Used for the hover label's second line. */
  description: string;
}

/** The settings row, which sits below the nav list rather than inside it. */
export interface SettingsEntry {
  id: "settings";
  label: string;
  href: string;
  description: string;
}

export const APP_NAV: readonly AppNavEntry[] = [
  {
    id: "apps",
    label: "Apps",
    href: "/apps",
    description: "Connect the services the assistant can use",
  },
  {
    id: "providers",
    label: "Providers",
    href: "/providers",
    description: "The accounts Qube can think with",
  },
  {
    id: "schedule",
    label: "Schedule",
    href: "/schedule",
    description: "Routines, reminders and the calendar",
  },
  {
    id: "goals",
    label: "Goals",
    href: "/goals",
    description: "What you want done, and the steps under it",
  },
  {
    id: "vault",
    label: "Vault",
    href: "/vault",
    description: "Cards, logins and contact details",
  },
] as const;

/** Settings is a page too, but it sits at the bottom of the sidebar. */
export const SETTINGS_ENTRY = {
  id: "settings",
  label: "Settings",
  href: "/settings",
  description: "Preferences, providers, voice and notifications",
} as const satisfies SettingsEntry;

/** Which page a pathname belongs to. Anything else is the conversation. */
export function pageForPathname(pathname: string | null | undefined): AppPageId {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  const match = [...APP_NAV, SETTINGS_ENTRY].find(
    (entry) => path === entry.href || path.startsWith(`${entry.href}/`),
  );
  return match?.id ?? "chat";
}

export function chatHref(): string {
  return "/";
}
