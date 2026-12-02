/**
 * Model wiring for a run: which client, and the provider options that ride
 * along with every call.
 *
 * Two details are easy to get wrong and expensive when they are:
 *
 * - The `providerOptions` key is the AI SDK provider name, not Qube's provider
 *   id. Every OpenAI-compatible provider Qube speaks to is a `createOpenAI`
 *   client, so reasoning effort goes under `openai.reasoningEffort` even for
 *   DeepSeek, Groq or a local endpoint. Mistral is the one exception with its
 *   own SDK.
 * - The prompt-cache key has to be stable per conversation, or the cached
 *   prefix is invalidated on every turn and the input cost roughly doubles.
 *
 * Both live here so a new provider cannot be added with one and forgotten.
 */

import { providerStore } from "./provider-store";
import { createPiModelClient, createPiModelClientForRequest } from "./model-client";

export interface ModelWiringOptions {
  modelName?: string;
  reasoningEffort?: string;
  request?: Request;
  /** Stable per conversation; the prompt cache hangs off it. */
  threadId?: string;
}

export interface ModelWiring {
  /** The client for this run. Throws when the model cannot be resolved. */
  model: ReturnType<typeof createPiModelClient>;
  /** Shape the AI SDK accepts (JSON values only). */
  providerOptions: Record<string, Record<string, string>>;
}

/** Resolve a model id to a client, preferring the request-scoped ChatGPT proxy. */
export function resolveModelClient(target: string, request?: Request) {
  const resolved = providerStore.getProviderByModel(target);
  if (resolved?.provider.id === "chatgpt") {
    if (!request) throw new Error(`ChatGPT model "${target}" requires request context.`);
    return createPiModelClientForRequest(target, request);
  }
  return createPiModelClient(target);
}

/**
 * Provider options for a run. `reasoningEffort` is only forwarded when the
 * provider actually understands it and the user asked for something other than
 * off; the cache key is only set where the provider supports it.
 */
export function buildProviderOptions(input: {
  providerId?: string;
  reasoningEffort?: string;
  threadId?: string;
}): Record<string, Record<string, string>> {
  const options: Record<string, Record<string, string>> = {};
  const effort = input.reasoningEffort;

  if (effort && effort !== "off") {
    if (input.providerId === "mistral") options.mistral = { reasoningEffort: effort };
    else options.openai = { reasoningEffort: effort };
  }

  // Cache only where it is understood: mistral has no prompt-cache key, and a
  // key on a provider that ignores it is dead weight in every request body.
  if (input.providerId !== "mistral" && input.threadId) {
    options.openai ??= {};
    options.openai.promptCacheKey = input.threadId;
    options.openai.promptCacheRetention = "24h";
  }

  return options;
}

/** Everything the loop needs to call a model. */
export function wireModel(opts: ModelWiringOptions): ModelWiring {
  const target = opts.modelName || "";
  const resolved = providerStore.getProviderByModel(target);
  const model = resolveModelClient(target, opts.request);
  return {
    model,
    providerOptions: buildProviderOptions({
      providerId: resolved?.provider.id,
      reasoningEffort: opts.reasoningEffort,
      threadId: opts.threadId,
    }),
  };
}
