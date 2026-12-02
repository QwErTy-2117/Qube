/**
 * The provider record Qube stores, independent of any screen.
 *
 * This used to live inside the settings dialog, which meant the server, the
 * chat route and the provider store all imported a 3,600-line React component
 * to get a type. The shape belongs with the provider layer; the page imports
 * it from here.
 */

export interface ProviderModelConfig {
  id: string;
  name: string;
  enabled: boolean;
  icon?: string;
  imageInput?: boolean;
  reasoning?: boolean;
  isBuiltIn?: boolean;
  /** Optional provider-reported context window (tokens). */
  contextWindow?: number;
  /** Optional provider-reported list price in USD per 1M tokens. */
  pricing?: {
    input: number;
    output: number;
    cachedInput?: number;
  };
}

export interface ProviderConfig {
  id: string;
  name: string;
  baseURL?: string;
  enabled: boolean;
  hasApiKey: boolean;
  apiKey?: string;
  isBuiltIn?: boolean;
  models: ProviderModelConfig[];
}
