/**
 * The marketplace's own apps.
 *
 * Most entries are Composio toolkits discovered at runtime. These are the ones
 * Qube implements itself, either because they are not a toolkit at all
 * (a GitHub App with its own device flow) or because they are messaging
 * transports that must live in this process (Telegram, WhatsApp).
 *
 * Composio's GitHub toolkit is deliberately absent: two GitHub connections that
 * disagree about which account is linked is worse than one that is right, so
 * `isComposioAppHidden` removes it from the marketplace list.
 */

export type AppCategory =
  | "Communication"
  | "Productivity"
  | "Developer"
  | "Files"
  | "Money"
  | "AI"
  | "Local";

export type LocalAppId = "github" | "telegram" | "whatsapp";

export interface LocalApp {
  id: LocalAppId;
  name: string;
  description: string;
  category: AppCategory;
  /** LobeHub icon key, rendered like every other app mark. */
  icon: string;
  /** What the agent can do once it is connected. */
  abilities: string[];
}

export const LOCAL_APPS: readonly LocalApp[] = [
  {
    id: "github",
    name: "GitHub",
    description: "Repositories, issues and pull requests through your own GitHub App.",
    category: "Developer",
    icon: "Github",
    abilities: [
      "Read repositories, issues and pull requests",
      "Open issues and comment as you",
      "Work on a branch and describe the change",
    ],
  },
  {
    id: "telegram",
    name: "Telegram",
    description: "Message you through a bot you own, and answer when you reply.",
    category: "Communication",
    icon: "Telegram",
    abilities: ["Send you a message when something finishes", "Continue a task from your phone", "Stay quiet when there is nothing to say"],
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    description: "Reach you on WhatsApp through a local bridge you run.",
    category: "Communication",
    icon: "WhatsApp",
    abilities: ["Deliver a finished result to your phone", "Pick a task back up from a reply"],
  },
] as const;

export function isLocalApp(id: string): id is LocalAppId {
  return LOCAL_APPS.some((app) => app.id === id);
}

export function localApp(id: string): LocalApp | undefined {
  return LOCAL_APPS.find((app) => app.id === id);
}

/** Composio toolkits the marketplace must not offer. */
const HIDDEN_COMPOSIO_APPS = new Set(["github", "telegram", "whatsapp"]);

export function isComposioAppHidden(id: string): boolean {
  return HIDDEN_COMPOSIO_APPS.has(id.toLowerCase());
}

/**
 * Category for a Composio app. Curated for the apps people actually connect;
 * everything else lands in Productivity rather than an "Other" bucket nobody
 * browses.
 */
const CATEGORY_OVERRIDES: Record<string, AppCategory> = {
  gmail: "Communication",
  google: "Productivity",
  outlook: "Communication",
  slack: "Communication",
  discord: "Communication",
  telegram: "Communication",
  whatsapp: "Communication",
  "microsoft-teams": "Communication",
  zoom: "Communication",
  notion: "Productivity",
  "google-calendar": "Productivity",
  calendar: "Productivity",
  todoist: "Productivity",
  trello: "Productivity",
  asana: "Productivity",
  linear: "Developer",
  jira: "Developer",
  atlassian: "Developer",
  gitlab: "Developer",
  vercel: "Developer",
  sentry: "Developer",
  supabase: "Developer",
  "google-drive": "Files",
  dropbox: "Files",
  onedrive: "Files",
  box: "Files",
  airtable: "Productivity",
  stripe: "Money",
  quickbooks: "Money",
  "google-sheets": "Productivity",
  openai: "AI",
  huggingface: "AI",
  replicate: "AI",
};

export function categoryFor(id: string, name?: string): AppCategory {
  const key = id.toLowerCase();
  const override = CATEGORY_OVERRIDES[key];
  if (override) return override;
  const haystack = `${key} ${(name || "").toLowerCase()}`;
  if (/mail|chat|message|slack|discord|telegram|whatsapp|teams|zoom/.test(haystack)) return "Communication";
  if (/git|code|deploy|dev|api|issue|sentry|vercel|linear/.test(haystack)) return "Developer";
  if (/drive|file|storage|dropbox|box|doc/.test(haystack)) return "Files";
  if (/pay|invoice|bank|stripe|money|quickbooks/.test(haystack)) return "Money";
  if (/ai|model|llm|hugging|replicate/.test(haystack)) return "AI";
  return "Productivity";
}

export const APP_CATEGORIES: readonly AppCategory[] = [
  "Communication",
  "Productivity",
  "Developer",
  "Files",
  "Money",
  "AI",
  "Local",
] as const;
