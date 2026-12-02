import { createOpenAI } from "@ai-sdk/openai";
import { createMistral } from "@ai-sdk/mistral";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createAzure } from "@ai-sdk/azure";
import type { LanguageModel } from "ai";
import { providerStore } from "./provider-store";
import { chatGptAuth } from "@/lib/chatgpt/handler";
import { OPENCODE_ZEN_HEADERS } from "./opencode-zen";
import { reasoningAwareFetch, withReasoningExtraction } from "./reasoning-stream";

type ChatModel = LanguageModel;

// OpenCode Zen model routing (https://opencode.ai/docs/zen/):
// - GPT / Grok / Muse-Spark families live behind /responses (OpenAI Responses API)
// - DeepSeek / GLM / Kimi / MiniMax / Big Pickle / free models live behind
//   /chat/completions (OpenAI Chat Completions API)
// - Claude / Qwen (Anthropic Messages API) and Gemini (Google Generative API)
//   need dedicated SDKs which Qube does not bundle — surface a clear error.
const ZEN_RESPONSES_PATTERNS = [/^gpt-/i, /^grok/i, /^muse-spark/i];
const ZEN_ANTHROPIC_PATTERNS = [/^claude/i, /^qwen/i];
const ZEN_GOOGLE_PATTERNS = [/^gemini/i];

/** Anthropic speaks the Messages API, not chat completions. */
function anthropicModel(provider: { apiKey?: string; baseURL?: string }, modelId: string) {
  const client = createAnthropic({
    apiKey: provider.apiKey || "",
    ...(provider.baseURL ? { baseURL: provider.baseURL } : {}),
  });
  return client(modelId);
}

/**
 * Azure hosts OpenAI models per resource and per deployment. A stored base URL
 * is either the resource root (`https://name.openai.azure.com`) or a full
 * deployment URL; the resource name is recovered from the first form so the
 * deployment stays the model id.
 */
function azureModel(provider: { apiKey?: string; baseURL?: string }, modelId: string) {
  const baseURL = provider.baseURL || "";
  const resource = /^https?:\/\/([a-z0-9-]+)\.openai\.azure\.com/i.exec(baseURL)?.[1];
  const client = resource
    ? createAzure({ apiKey: provider.apiKey || "", resourceName: resource })
    : createAzure({ apiKey: provider.apiKey || "", ...(baseURL ? { baseURL } : {}) });
  return client(modelId);
}

function isZenResponsesModel(modelId: string): boolean {
  return ZEN_RESPONSES_PATTERNS.some((re) => re.test(modelId));
}

function zenUnsupportedReason(modelId: string): string | null {
  if (ZEN_ANTHROPIC_PATTERNS.some((re) => re.test(modelId))) {
    return (
      `Zen model "${modelId}" uses the Anthropic Messages API (https://opencode.ai/zen/v1/messages), ` +
      `which Qube does not support yet. Pick a GPT, DeepSeek, GLM, Kimi, MiniMax or Big Pickle model instead, ` +
      `or use the provider's direct API key.`
    );
  }
  if (ZEN_GOOGLE_PATTERNS.some((re) => re.test(modelId))) {
    return (
      `Zen model "${modelId}" uses the Google Generative API, which Qube does not support yet. ` +
      `Pick a GPT, DeepSeek, GLM, Kimi, MiniMax or Big Pickle model instead.`
    );
  }
  if (/^jev-/i.test(modelId)) {
    return (
      `Zen model "${modelId}" uses a custom SystemOne endpoint which Qube does not support. ` +
      `Pick another Zen model.`
    );
  }
  return null;
}

export function createPiModelClient(qualifiedModelId?: string | null): ChatModel {
  let modelIdToUse = qualifiedModelId;
  if (!modelIdToUse || modelIdToUse === "undefined" || modelIdToUse === "null") {
    modelIdToUse = providerStore.getDefaultModelId() || "";
  }

  let result = providerStore.getProviderByModel(modelIdToUse);
  if (!result) {
    const defaultModel = providerStore.getDefaultModelId();
    if (defaultModel && defaultModel !== modelIdToUse) {
      result = providerStore.getProviderByModel(defaultModel);
      if (result) {
        modelIdToUse = defaultModel;
      }
    }
  }

  if (!result) {
    throw new Error(
      `No provider found for model "${modelIdToUse || qualifiedModelId}". Make sure the provider is configured and synced.`
    );
  }
  const { provider, modelId } = result;

  if (provider.id === "chatgpt") {
    throw new Error(
      `ChatGPT model "${modelIdToUse}" requires request context (user session). Use createPiModelClientForRequest() from a route handler.`
    );
  }

  const effectiveBaseURL = provider.baseURL;

  if (provider.id === "mistral") {
    const client = createMistral({
      apiKey: provider.apiKey || "",
      baseURL: effectiveBaseURL,
    });
    return withReasoningExtraction(client.chat(modelId));
  }

  if (provider.id === "opencode") {
    const unsupported = zenUnsupportedReason(modelId);
    if (unsupported) throw new Error(unsupported);
    const client = createOpenAI({
      apiKey: provider.apiKey || "",
      baseURL: effectiveBaseURL || "https://opencode.ai/zen/v1",
      headers: OPENCODE_ZEN_HEADERS,
      fetch: reasoningAwareFetch as any,
    });
    // GPT/Grok/Muse-Spark live behind /responses; everything else Qube
    // supports lives behind /chat/completions.
    if (isZenResponsesModel(modelId)) {
      return withReasoningExtraction((client as any).responses(modelId));
    }
    return withReasoningExtraction(client.chat(modelId));
  }

  if (provider.id === "anthropic") {
    return withReasoningExtraction(anthropicModel(provider, modelId) as any);
  }

  if (provider.id === "azure") {
    return withReasoningExtraction(azureModel(provider, modelId) as any);
  }

  const client = createOpenAI({
    apiKey: provider.apiKey || "",
    baseURL: effectiveBaseURL,
    fetch: reasoningAwareFetch as any,
  });
  return withReasoningExtraction(client.chat(modelId));
}

export function createPiModelClientForRequest(
  qualifiedModelId: string | null | undefined,
  request: Request
): ChatModel {
  let modelIdToUse = qualifiedModelId;
  if (!modelIdToUse || modelIdToUse === "undefined" || modelIdToUse === "null") {
    modelIdToUse = providerStore.getDefaultModelId() || "";
  }

  let result = providerStore.getProviderByModel(modelIdToUse);
  if (!result) {
    const defaultModel = providerStore.getDefaultModelId();
    if (defaultModel && defaultModel !== modelIdToUse) {
      result = providerStore.getProviderByModel(defaultModel);
      if (result) {
        modelIdToUse = defaultModel;
      }
    }
  }

  if (!result) {
    throw new Error(
      `No provider found for model "${modelIdToUse || qualifiedModelId}". Make sure the provider is configured and synced.`
    );
  }
  const { provider, modelId } = result;

  if (provider.id === "chatgpt") {
    const baseFetch = chatGptAuth.proxyFetch(request) as typeof fetch;
    // Use an absolute base URL derived from the incoming request origin.
    // A relative "/api/chatgpt" works in the browser but Node's fetch (and
    // some AI SDK URL joins) require absolute URLs server-side — a relative
    // base was surfacing as failed ChatGPT calls that looked like quota errors.
    let origin = "";
    try {
      origin = new URL(request.url).origin;
    } catch {}
    const baseURL = origin ? `${origin}/api/chatgpt` : "/api/chatgpt";
    const client = createOpenAI({
      baseURL,
      apiKey: "login-with-chatgpt-proxy",
      fetch: baseFetch as any,
    });
    return withReasoningExtraction((client as any).responses(modelId));
  }

  const effectiveBaseURL = provider.baseURL;

  if (provider.id === "mistral") {
    const client = createMistral({
      apiKey: provider.apiKey || "",
      baseURL: effectiveBaseURL,
    });
    return withReasoningExtraction(client.chat(modelId));
  }

  if (provider.id === "opencode") {
    const unsupported = zenUnsupportedReason(modelId);
    if (unsupported) throw new Error(unsupported);
    const client = createOpenAI({
      apiKey: provider.apiKey || "",
      baseURL: effectiveBaseURL || "https://opencode.ai/zen/v1",
      headers: OPENCODE_ZEN_HEADERS,
      fetch: reasoningAwareFetch as any,
    });
    if (isZenResponsesModel(modelId)) {
      return withReasoningExtraction((client as any).responses(modelId));
    }
    return withReasoningExtraction(client.chat(modelId));
  }

  if (provider.id === "anthropic") {
    return withReasoningExtraction(anthropicModel(provider, modelId) as any);
  }

  if (provider.id === "azure") {
    return withReasoningExtraction(azureModel(provider, modelId) as any);
  }

  const client = createOpenAI({
    apiKey: provider.apiKey || "",
    baseURL: effectiveBaseURL,
    fetch: reasoningAwareFetch as any,
  });
  return withReasoningExtraction(client.chat(modelId));
}

export function isChatGPTModel(qualifiedModelId?: string | null): boolean {
  if (!qualifiedModelId) {
    const def = providerStore.getDefaultModelId();
    if (!def) return false;
    qualifiedModelId = def;
  }
  return qualifiedModelId.startsWith("chatgpt:");
}

// Back-compat re-exports used by older callers that imported from pi/model-client directly
export const createModelClient = createPiModelClient;
export const createModelClientForRequest = createPiModelClientForRequest;
