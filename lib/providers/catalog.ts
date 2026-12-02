/**
 * The provider catalog.
 *
 * Order is popularity, using 2026 evidence rather than memory:
 * - Menlo Ventures' enterprise API spend (Nov 2026): Anthropic 55%, OpenAI 31%,
 *   Google 9%, the rest under 5% combined.
 * - Stack Overflow 2026 (n≈11.9k): Anthropic 74.6%, OpenAI 74.3%, Google 54.5%,
 *   Microsoft/Azure 26.4%, DeepSeek 18.9%, Mistral 9.8%, xAI 7.6%.
 * - OpenRouter traffic: DeepSeek leads token volume; Fireworks and Together both
 *   passed a $1B run rate as open-weight inference clouds.
 * - Meta's first-party Llama API was wound down in July 2026 (its own docs now
 *   serve the Meta Model API for Muse models), so Llama is reached through the
 *   hosts below — Groq, Together, Fireworks, OpenRouter — instead of a
 *   first-party row that no longer accepts new keys.
 *
 * `transport` says how Qube can talk to the provider today. Anything that is
 * not `openai` or `mistral` needs an adapter that does not exist yet, and the
 * UI says so instead of offering a connection that would fail.
 */

export type ProviderTransport = "openai" | "mistral" | "anthropic" | "azure" | "local";

export interface ProviderCatalogEntry {
  id: string;
  name: string;
  /** One line shown in the list and on the detail page. */
  description: string;
  transport: ProviderTransport;
  baseURL?: string;
  /** Where the user creates a key. */
  keyUrl?: string;
  docsUrl?: string;
  /** Icon key in lib/provider-icons.tsx. */
  icon: string;
  kind: "api" | "local";
  /** Popularity rank, 1-based. */
  rank: number;
}

export const POPULAR_PROVIDERS: readonly ProviderCatalogEntry[] = [
  {
    id: "openai",
    name: "OpenAI",
    description: "GPT models directly from OpenAI.",
    transport: "openai",
    baseURL: "https://api.openai.com/v1",
    keyUrl: "https://platform.openai.com/api-keys",
    icon: "OpenAI",
    kind: "api",
    rank: 1,
  },
  {
    id: "anthropic",
    name: "Anthropic",
    description: "Claude models through the Anthropic API (Messages).",
    transport: "anthropic",
    baseURL: "https://api.anthropic.com/v1",
    keyUrl: "https://console.anthropic.com/settings/keys",
    icon: "Anthropic",
    kind: "api",
    rank: 2,
  },
  {
    id: "google",
    name: "Google Gemini",
    description: "Gemini models from Google AI Studio.",
    transport: "openai",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyUrl: "https://aistudio.google.com/apikey",
    icon: "Gemini",
    kind: "api",
    rank: 3,
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    description: "DeepSeek chat and reasoning models.",
    transport: "openai",
    baseURL: "https://api.deepseek.com/v1",
    keyUrl: "https://platform.deepseek.com/api_keys",
    icon: "DeepSeek",
    kind: "api",
    rank: 4,
  },
  {
    id: "xai",
    name: "xAI",
    description: "Grok models from xAI.",
    transport: "openai",
    baseURL: "https://api.x.ai/v1",
    keyUrl: "https://console.x.ai",
    icon: "XAI",
    kind: "api",
    rank: 5,
  },
  {
    id: "mistral",
    name: "Mistral",
    description: "Mistral's own models over its native API.",
    transport: "mistral",
    baseURL: "https://api.mistral.ai/v1",
    keyUrl: "https://console.mistral.ai/api-keys",
    icon: "Mistral",
    kind: "api",
    rank: 6,
  },
  {
    id: "groq",
    name: "Groq",
    description: "Very fast inference for open-weight models, including Llama.",
    transport: "openai",
    baseURL: "https://api.groq.com/openai/v1",
    keyUrl: "https://console.groq.com/keys",
    icon: "Groq",
    kind: "api",
    rank: 7,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    description: "One key for hundreds of models across providers.",
    transport: "openai",
    baseURL: "https://openrouter.ai/api/v1",
    keyUrl: "https://openrouter.ai/keys",
    icon: "OpenRouter",
    kind: "api",
    rank: 8,
  },
  {
    id: "together",
    name: "Together AI",
    description: "Hosted open-weight inference, including Llama and Qwen.",
    transport: "openai",
    baseURL: "https://api.together.xyz/v1",
    keyUrl: "https://api.together.ai/settings/api-keys",
    icon: "Together",
    kind: "api",
    rank: 9,
  },
  {
    id: "fireworks",
    name: "Fireworks",
    description: "Fast serverless inference for open models.",
    transport: "openai",
    baseURL: "https://api.fireworks.ai/inference/v1",
    keyUrl: "https://fireworks.ai/account/api-keys",
    icon: "Fireworks",
    kind: "api",
    rank: 10,
  },
  {
    id: "perplexity",
    name: "Perplexity",
    description: "Sonar models with live web grounding.",
    transport: "openai",
    baseURL: "https://api.perplexity.ai",
    keyUrl: "https://www.perplexity.ai/settings/api",
    icon: "Perplexity",
    kind: "api",
    rank: 11,
  },
  {
    id: "cohere",
    name: "Cohere",
    description: "Command models for enterprise use.",
    transport: "openai",
    baseURL: "https://api.cohere.com/v1",
    keyUrl: "https://dashboard.cohere.com/api-keys",
    icon: "Cohere",
    kind: "api",
    rank: 12,
  },
  {
    id: "azure",
    name: "Azure OpenAI",
    description: "OpenAI models hosted in your Azure resource.",
    transport: "azure",
    baseURL: "https://your-resource.openai.azure.com",
    keyUrl: "https://portal.azure.com",
    icon: "Azure",
    kind: "api",
    rank: 13,
  },
  {
    id: "ollama",
    name: "Ollama",
    description: "Models running on this computer. No key, nothing leaves the machine.",
    transport: "local",
    baseURL: "http://localhost:11434/v1",
    icon: "Ollama",
    kind: "local",
    rank: 14,
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    description: "Local models served by LM Studio.",
    transport: "local",
    baseURL: "http://localhost:1234/v1",
    icon: "LmStudio",
    kind: "local",
    rank: 15,
  },
] as const;

/**
 * Subscription-style accounts. These are planes rather than keys: the account
 * is signed in, and what matters is how much of the plan's allowance is left.
 */
export interface SubscriptionEntry {
  id: "chatgpt" | "claude";
  name: string;
  description: string;
  icon: string;
  /** True when Qube can complete the sign-in itself. */
  signIn: "device" | "local-session";
}

export const SUBSCRIPTIONS: readonly SubscriptionEntry[] = [
  {
    id: "chatgpt",
    name: "ChatGPT",
    description: "Use a ChatGPT plan through OpenAI's device sign-in.",
    icon: "OpenAI",
    signIn: "device",
  },
  {
    id: "claude",
    name: "Claude",
    description: "Reads the plan allowance from a Claude Code login on this machine.",
    icon: "Claude",
    signIn: "local-session",
  },
] as const;

export function providerById(id: string): ProviderCatalogEntry | undefined {
  return POPULAR_PROVIDERS.find((entry) => entry.id === id);
}

/** Every transport in the catalog has a client in `lib/pi/model-client.ts`. */
export function transportSupported(entry: ProviderCatalogEntry): boolean {
  return (
    entry.transport === "openai" ||
    entry.transport === "mistral" ||
    entry.transport === "anthropic" ||
    entry.transport === "azure" ||
    entry.transport === "local"
  );
}

/**
 * A per-row hint shown instead of the description. Azure needs a resource
 * endpoint before its key means anything, so it says so rather than looking
 * identical to the others.
 */
export function transportNote(entry: ProviderCatalogEntry): string | null {
  if (entry.transport === "azure") return "Needs your Azure resource endpoint and a deployment name";
  return null;
}
