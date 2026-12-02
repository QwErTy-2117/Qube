"use client";

/**
 * Shared provider registry — the single source for the ProviderConfig type,
 * the built-in provider catalog, and model/provider icon helpers.
 * (Extracted from the retired settings dialog during the redesign.)
 */

import {
  OpenAI,
  Anthropic,
  Claude,
  DeepSeek,
  Gemini,
  Google,
  Groq,
  Mistral,
  Cohere,
  Together,
  Fireworks,
  OpenRouter,
  Ollama,
  LmStudio,
  XAI,
  Perplexity,
  Cerebras,
  SambaNova,
  DeepInfra,
  Nebius,
  Novita,
  SiliconCloud,
  Moonshot,
  Zhipu,
  Minimax,
  Stepfun,
  AlibabaCloud,
  Volcengine,
  Hunyuan,
  Spark,
  Yi,
  Upstage,
  Ai21,
  Replicate,
  HuggingFace,
  Bedrock,
  Azure,
  VertexAI,
  Anyscale,
  Nvidia,
  Cloudflare,
  Vercel,
  PPIO,
  Github,
  OpenCode,
} from "@lobehub/icons";
import { SparklesIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ProviderConfig {
  id: string;
  name: string;
  baseURL?: string;
  enabled: boolean;
  hasApiKey: boolean;
  apiKey?: string;
  isBuiltIn?: boolean;
  models: {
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
  }[];
}

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: "openai",
    name: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    baseURL: "https://api.anthropic.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    baseURL: "https://api.deepseek.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "google",
    name: "Google Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "together",
    name: "Together AI",
    baseURL: "https://api.together.xyz/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "fireworks",
    name: "Fireworks",
    baseURL: "https://api.fireworks.ai/inference/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "groq",
    name: "Groq",
    baseURL: "https://api.groq.com/openai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "mistral",
    name: "Mistral",
    baseURL: "https://api.mistral.ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "cohere",
    name: "Cohere",
    baseURL: "https://api.cohere.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "ollama",
    name: "Ollama",
    baseURL: "http://localhost:11434/v1",
    enabled: false,
    hasApiKey: false,
    models: [],
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    baseURL: "http://localhost:1234/v1",
    enabled: false,
    hasApiKey: false,
    models: [],
  },
  // --- 30 most used additional providers ---
  {
    id: "xai",
    name: "xAI",
    baseURL: "https://api.x.ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "perplexity",
    name: "Perplexity",
    baseURL: "https://api.perplexity.ai",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "cerebras",
    name: "Cerebras",
    baseURL: "https://api.cerebras.ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "sambanova",
    name: "SambaNova",
    baseURL: "https://api.sambanova.ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "deepinfra",
    name: "DeepInfra",
    baseURL: "https://api.deepinfra.com/v1/openai",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "nebius",
    name: "Nebius",
    baseURL: "https://api.studio.nebius.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "novita",
    name: "Novita",
    baseURL: "https://api.novita.ai/v3/openai",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "siliconflow",
    name: "SiliconFlow",
    baseURL: "https://api.siliconflow.cn/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "moonshot",
    name: "Moonshot",
    baseURL: "https://api.moonshot.ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "zhipu",
    name: "Zhipu",
    baseURL: "https://open.bigmodel.cn/api/paas/v4",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "minimax",
    name: "MiniMax",
    baseURL: "https://api.minimax.io/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "stepfun",
    name: "Stepfun",
    baseURL: "https://api.stepfun.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "alibaba",
    name: "Alibaba Cloud",
    baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "volcengine",
    name: "Volcengine",
    baseURL: "https://ark.cn-beijing.volces.com/api/v3",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "hunyuan",
    name: "Hunyuan",
    baseURL: "https://api.hunyuan.cloud.tencent.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "spark",
    name: "Spark",
    baseURL: "https://spark-api-open.xf-yun.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "yi",
    name: "Yi",
    baseURL: "https://api.lingyiwanwu.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "upstage",
    name: "Upstage",
    baseURL: "https://api.upstage.ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "ai21",
    name: "AI21",
    baseURL: "https://api.ai21.com/studio/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "replicate",
    name: "Replicate",
    baseURL: "https://api.replicate.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    baseURL: "https://router.huggingface.co/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "bedrock",
    name: "Bedrock",
    baseURL: "https://bedrock-runtime.us-east-1.amazonaws.com",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "azure",
    name: "Azure OpenAI",
    baseURL: "https://YOUR_RESOURCE.openai.azure.com",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "vertexai",
    name: "Vertex AI",
    baseURL: "https://aiplatform.googleapis.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "anyscale",
    name: "Anyscale",
    baseURL: "https://api.endpoints.anyscale.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "nvidia",
    name: "NVIDIA",
    baseURL: "https://integrate.api.nvidia.com/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    baseURL: "https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "vercel",
    name: "Vercel",
    baseURL: "https://ai-gateway.vercel.sh/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "ppio",
    name: "PPIO",
    baseURL: "https://api.ppinfra.com/v3/openai",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "github",
    name: "GitHub Models",
    baseURL: "https://models.github.ai/inference",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "opencode",
    name: "OpenCode Zen",
    baseURL: "https://opencode.ai/zen/v1",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "custom",
    name: "Custom OpenAI",
    baseURL: "",
    enabled: false,
    hasApiKey: true,
    models: [],
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    baseURL: "/api/chatgpt",
    enabled: false,
    hasApiKey: false,
    models: [],
  },
];

export const LOBE_ICONS_MAP: Record<string, any> = {
  OpenAI,
  Anthropic,
  Claude,
  DeepSeek,
  Gemini,
  Google,
  Groq,
  Mistral,
  Cohere,
  Together,
  Fireworks,
  OpenRouter,
  Ollama,
  LmStudio,
  XAI,
  Perplexity,
  Cerebras,
  SambaNova,
  DeepInfra,
  Nebius,
  Novita,
  SiliconCloud,
  Moonshot,
  Zhipu,
  Minimax,
  Stepfun,
  AlibabaCloud,
  Volcengine,
  Hunyuan,
  Spark,
  Yi,
  Upstage,
  Ai21,
  Replicate,
  HuggingFace,
  Bedrock,
  Azure,
  VertexAI,
  Anyscale,
  Nvidia,
  Cloudflare,
  Vercel,
  PPIO,
  Github,
  OpenCode,
};

const PROVIDER_ID_TO_ICON: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
  google: "Gemini",
  openrouter: "OpenRouter",
  together: "Together",
  fireworks: "Fireworks",
  groq: "Groq",
  mistral: "Mistral",
  cohere: "Cohere",
  ollama: "Ollama",
  lmstudio: "LmStudio",
  xai: "XAI",
  perplexity: "Perplexity",
  cerebras: "Cerebras",
  sambanova: "SambaNova",
  deepinfra: "DeepInfra",
  nebius: "Nebius",
  novita: "Novita",
  siliconflow: "SiliconCloud",
  moonshot: "Moonshot",
  zhipu: "Zhipu",
  minimax: "Minimax",
  stepfun: "Stepfun",
  alibaba: "AlibabaCloud",
  volcengine: "Volcengine",
  hunyuan: "Hunyuan",
  spark: "Spark",
  yi: "Yi",
  upstage: "Upstage",
  ai21: "Ai21",
  replicate: "Replicate",
  huggingface: "HuggingFace",
  bedrock: "Bedrock",
  azure: "Azure",
  vertexai: "VertexAI",
  anyscale: "Anyscale",
  nvidia: "Nvidia",
  cloudflare: "Cloudflare",
  vercel: "Vercel",
  ppio: "PPIO",
  github: "Github",
  custom: "OpenAI",
  opencode: "OpenCode",
  chatgpt: "OpenAI",
};

export function renderLobeIcon(iconName: string, size: number = 24, className?: string) {
  const IconComp = LOBE_ICONS_MAP[iconName];
  if (!IconComp) return <SparklesIcon className={cn("size-6 text-muted-foreground/60", className)} />;
  if (IconComp.Color) {
    return <IconComp.Color size={size} className={className} />;
  }
  return <IconComp size={size} className={className} />;
}

export function detectModelIcon(modelId: unknown, providerId: unknown): string {
  const lowerId = String(modelId ?? "").toLowerCase();
  const lowerProv = String(providerId ?? "").toLowerCase();
  if (lowerId.includes("deepseek")) return "DeepSeek";
  if (lowerId.includes("claude") || lowerId.includes("anthropic")) return "Claude";
  if (lowerId.includes("gpt") || lowerId.includes("openai") || lowerId.includes("o1")) return "OpenAI";
  if (lowerId.includes("gemini")) return "Gemini";
  if (lowerId.includes("mistral")) return "Mistral";
  if (lowerId.includes("groq") || lowerId.includes("llama")) return "Groq";
  if (lowerId.includes("cohere")) return "Cohere";
  if (lowerId.includes("together")) return "Together";
  if (lowerId.includes("fireworks")) return "Fireworks";
  if (lowerId.includes("openrouter")) return "OpenRouter";
  if (lowerId.includes("ollama")) return "Ollama";
  if (lowerId.includes("lmstudio") || lowerId.includes("lm-studio")) return "LmStudio";

  if (lowerProv === "openai") return "OpenAI";
  if (lowerProv === "anthropic") return "Anthropic";
  if (lowerProv === "deepseek") return "DeepSeek";
  if (lowerProv === "gemini" || lowerProv === "google") return "Gemini";
  if (lowerProv === "groq") return "Groq";
  if (lowerProv === "mistral") return "Mistral";
  if (lowerProv === "cohere") return "Cohere";
  if (lowerProv === "together") return "Together";
  if (lowerProv === "fireworks") return "Fireworks";
  if (lowerProv === "openrouter") return "OpenRouter";
  if (lowerProv === "ollama") return "Ollama";
  if (lowerProv === "lmstudio") return "LmStudio";
  if (lowerProv === "xai") return "XAI";
  if (lowerProv === "perplexity") return "Perplexity";
  if (lowerProv === "cerebras") return "Cerebras";
  if (lowerProv === "sambanova") return "SambaNova";
  if (lowerProv === "deepinfra") return "DeepInfra";
  if (lowerProv === "nebius") return "Nebius";
  if (lowerProv === "novita") return "Novita";
  if (lowerProv === "siliconflow") return "SiliconCloud";
  if (lowerProv === "moonshot") return "Moonshot";
  if (lowerProv === "zhipu") return "Zhipu";
  if (lowerProv === "minimax") return "Minimax";
  if (lowerProv === "stepfun") return "Stepfun";
  if (lowerProv === "alibaba") return "AlibabaCloud";
  if (lowerProv === "volcengine") return "Volcengine";
  if (lowerProv === "hunyuan") return "Hunyuan";
  if (lowerProv === "spark") return "Spark";
  if (lowerProv === "yi") return "Yi";
  if (lowerProv === "upstage") return "Upstage";
  if (lowerProv === "ai21") return "Ai21";
  if (lowerProv === "replicate") return "Replicate";
  if (lowerProv === "huggingface") return "HuggingFace";
  if (lowerProv === "bedrock") return "Bedrock";
  if (lowerProv === "azure") return "Azure";
  if (lowerProv === "vertexai") return "VertexAI";
  if (lowerProv === "anyscale") return "Anyscale";
  if (lowerProv === "nvidia") return "Nvidia";
  if (lowerProv === "cloudflare") return "Cloudflare";
  if (lowerProv === "vercel") return "Vercel";
  if (lowerProv === "ppio") return "PPIO";
  if (lowerProv === "github") return "Github";
  if (lowerProv === "opencode") return "OpenCode";

  return "OpenAI";
}
