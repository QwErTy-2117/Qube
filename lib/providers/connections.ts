"use client";

import type { ProviderConfig } from "@/lib/providers/config";

/**
 * The single read/write path for provider connections.
 *
 * The list is authoritative on the server (`/api/providers/sync`), cached in
 * localStorage so the page paints instantly. Writes always persist the whole
 * merged list: a provider the user never touched must survive an edit made
 * somewhere else.
 */

const CACHE_KEY = "qube-providers";
const CHANGED_EVENT = "qube-providers-changed";

export type { ProviderConfig };

export function hasUsableModel(provider: ProviderConfig): boolean {
  return provider.enabled && provider.models.some((model) => model.enabled);
}

/** Connected means it can actually answer: enabled, with a key unless it is local. */
export function isConnected(provider: ProviderConfig): boolean {
  if (!provider.enabled) return false;
  if (!hasUsableModel(provider)) return false;
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(provider.baseURL || "");
  return local || Boolean(provider.apiKey);
}

export function enabledModelCount(provider: ProviderConfig): number {
  return provider.models.filter((model) => model.enabled).length;
}

export async function loadProviders(): Promise<ProviderConfig[]> {
  try {
    const res = await fetch("/api/providers/sync", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { providers?: ProviderConfig[] };
      if (Array.isArray(data.providers) && data.providers.length > 0) {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(data.providers));
        } catch {}
        return data.providers;
      }
    }
  } catch {}
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProviderConfig[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export async function saveProviders(providers: ProviderConfig[]): Promise<void> {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(providers));
  } catch {}
  try {
    window.dispatchEvent(new Event(CHANGED_EVENT));
  } catch {}
  const res = await fetch("/api/providers/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ providers }),
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw new Error(payload?.error || "Could not save the connection.");
  }
}

/** Insert or replace one provider, keeping every other entry untouched. */
export function upsertProvider(list: ProviderConfig[], next: ProviderConfig): ProviderConfig[] {
  const index = list.findIndex((entry) => entry.id === next.id);
  if (index === -1) return [...list, next];
  const copy = list.slice();
  copy[index] = next;
  return copy;
}

export function newProviderDraft(input: {
  id: string;
  name: string;
  baseURL: string;
  apiKey?: string;
}): ProviderConfig {
  return {
    id: input.id,
    name: input.name,
    baseURL: input.baseURL.replace(/\/+$/, ""),
    enabled: false,
    hasApiKey: true,
    apiKey: input.apiKey?.trim() || undefined,
    models: [],
  };
}

/** A stable id for a provider the user added by hand. */
export function customProviderId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return `custom-${slug || "provider"}`;
}

export interface DiscoveredModel {
  id: string;
  name?: string;
  contextWindow?: number;
  imageInput?: boolean;
  reasoning?: boolean;
}

/** Ask the provider what it serves, so the user never types model ids. */
export async function discoverModels(input: {
  providerId: string;
  baseURL: string;
  apiKey?: string;
}): Promise<DiscoveredModel[]> {
  const res = await fetch("/api/providers/models", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "Could not list models from this provider.");
  const models = (data?.models ?? data?.data ?? []) as DiscoveredModel[];
  return models
    .filter((model) => model && typeof model.id === "string")
    .map((model) => ({
      id: model.id,
      name: model.name || model.id,
      contextWindow: model.contextWindow,
      imageInput: model.imageInput,
      reasoning: model.reasoning,
    }));
}

export function toProviderModels(models: DiscoveredModel[], enabled = true): ProviderConfig["models"] {
  return models.map((model) => ({
    id: model.id,
    name: model.name || model.id,
    enabled,
    imageInput: model.imageInput,
    reasoning: model.reasoning,
    contextWindow: model.contextWindow,
  }));
}
