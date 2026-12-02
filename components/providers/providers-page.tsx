"use client";

/**
 * Providers — Qube works directly with AI providers (no harness layer), so
 * this page mirrors OpenBot's provider experience:
 *
 *   1. Circular subscription components at the top (provider icon, OpenBot
 *      hover treatment, opens the provider page; also serve as the icon in
 *      the connected list when connected).
 *   2. Connected providers.
 *   3. Other providers.
 *   4. Custom provider — multiple, independently configurable endpoints.
 *
 * A back arrow navigates back (Qube has no tall header to host a back link
 * otherwise, matching OpenBot's provider-page back button).
 */

import { useCallback, useEffect, useMemo, useState, type FC } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  Loader2Icon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  TrashIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SwitchToggle } from "@/components/settings/switch-toggle";
import { renderLobeIcon, detectModelIcon, type ProviderConfig } from "@/components/shared/provider-registry";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";

// ---------------------------------------------------------------------------
// Provider catalog — the 15 most popular AI API providers, real icons via
// @lobehub/icons (the same icon set the model picker already uses).
// ---------------------------------------------------------------------------

export type ProviderDef = {
  id: string;
  name: string;
  /** lobehub icon component name (rendered via renderLobeIcon). */
  icon: string;
  color: string;
  /** subscription providers show the circular chip + dedicated page. */
  subscription?: boolean;
  baseUrl?: string;
  description: string;
};

export const PROVIDERS: ProviderDef[] = [
  { id: "openai", name: "OpenAI", icon: "OpenAI", color: "#10a37f", baseUrl: "https://api.openai.com/v1", description: "GPT models — the default OpenAI-compatible API." },
  { id: "anthropic", name: "Claude", icon: "Claude", color: "#d97757", subscription: true, baseUrl: "https://api.anthropic.com", description: "Claude models via API, or connect your Claude subscription." },
  { id: "chatgpt", name: "ChatGPT", icon: "OpenAI", color: "#10a37f", subscription: true, description: "Use your ChatGPT subscription (Codex plan) as Qube's engine." },
  { id: "google", name: "Google", icon: "Gemini", color: "#4285f4", baseUrl: "https://generativelanguage.googleapis.com", description: "Gemini models via the Google AI API." },
  { id: "groq", name: "Groq", icon: "Groq", color: "#f55036", baseUrl: "https://api.groq.com/openai/v1", description: "Ultra-fast open-model inference (Llama, Mixtral…)." },
  { id: "mistral", name: "Mistral", icon: "Mistral", color: "#fa520f", baseUrl: "https://api.mistral.ai/v1", description: "Mistral and Mixtral models." },
  { id: "deepseek", name: "DeepSeek", icon: "DeepSeek", color: "#4d6bfe", baseUrl: "https://api.deepseek.com/v1", description: "DeepSeek V3 and reasoning models." },
  { id: "xai", name: "xAI", icon: "XAI", color: "#000000", baseUrl: "https://api.x.ai/v1", description: "Grok models via the xAI API." },
  { id: "openrouter", name: "OpenRouter", icon: "OpenRouter", color: "#6467f2", baseUrl: "https://openrouter.ai/api/v1", description: "One key, hundreds of models from every major lab." },
  { id: "azure", name: "Azure OpenAI", icon: "Azure", color: "#0078d4", description: "Azure-hosted OpenAI deployments with enterprise auth." },
  { id: "together", name: "Together AI", icon: "Together", color: "#0f6fff", baseUrl: "https://api.together.xyz/v1", description: "Open-source models hosted by Together." },
  { id: "fireworks", name: "Fireworks AI", icon: "Fireworks", color: "#ff2d55", baseUrl: "https://api.fireworks.ai/inference/v1", description: "Fast hosted open models with function calling." },
  { id: "perplexity", name: "Perplexity", icon: "Perplexity", color: "#20808d", baseUrl: "https://api.perplexity.ai", description: "Sonar models with live web answers." },
  { id: "cohere", name: "Cohere", icon: "Cohere", color: "#39594d", baseUrl: "https://api.cohere.com/v2", description: "Command R models with tool use and citations." },
  { id: "ollama", name: "Ollama", icon: "Ollama", color: "#111111", baseUrl: "http://localhost:11434/v1", description: "Run local models on your own machine — fully offline." },
];

// ---------------------------------------------------------------------------
// Persisted provider config (same qube-providers contract as the runtime).
// ---------------------------------------------------------------------------

type CustomProvider = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  models: Array<{ id: string; name: string; enabled: boolean; reasoning?: boolean }>;
};

const LS_PROVIDERS = "qube-providers";
const LS_CUSTOM = "qube-custom-providers";
const LS_DEFAULT_MODEL = "qube-default-model";

function loadProviders(): ProviderConfig[] {
  try {
    const raw = localStorage.getItem(LS_PROVIDERS);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

function loadCustom(): CustomProvider[] {
  try {
    const raw = localStorage.getItem(LS_CUSTOM);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

/**
 * Persist providers AND sync them to the server store (the chat model
 * client reads from the server). Custom providers are merged into the main
 * provider list as independent OpenAI-compatible entries.
 */
function persistAll(list: ProviderConfig[], custom: CustomProvider[], defaultModelId?: string) {
  try {
    localStorage.setItem(LS_PROVIDERS, JSON.stringify(list));
    localStorage.setItem(LS_CUSTOM, JSON.stringify(custom));
    window.dispatchEvent(new Event("qube-providers-changed"));
  } catch {}
  const merged: ProviderConfig[] = [...list];
  for (const cp of custom) {
    merged.push({
      id: cp.id,
      name: cp.name,
      baseURL: cp.baseUrl,
      apiKey: cp.apiKey,
      hasApiKey: !!cp.apiKey,
      enabled: cp.models.length > 0,
      models: cp.models as ProviderConfig["models"],
    });
  }
  fetch("/api/providers/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      providers: merged,
      defaultModelId:
        defaultModelId ?? localStorage.getItem(LS_DEFAULT_MODEL) ?? undefined,
    }),
  }).catch(() => {});
}

function saveProviders(list: ProviderConfig[]) {
  persistAll(list, loadCustom());
}

function saveCustom(list: CustomProvider[]) {
  persistAll(loadProviders(), list);
}

// ---------------------------------------------------------------------------
// Circular provider chip — OpenBot's subscription component treatment.
// ---------------------------------------------------------------------------

const ProviderCircle: FC<{
  def: ProviderDef;
  connected: boolean;
  onClick: () => void;
}> = ({ def, connected, onClick }) => (
  <button
    onClick={onClick}
    title={def.name}
    aria-label={def.name}
    className={cn(
      "group relative flex size-16 shrink-0 flex-col items-center justify-center rounded-full transition-all duration-150 active:scale-95",
      connected
        ? "bg-[var(--qube-accent-soft)] ring-2 ring-[var(--qube-accent)]"
        : "bg-[var(--qube-surface)] ring-1 ring-[var(--qube-border)] hover:ring-[var(--qube-border-strong)] hover:bg-[var(--qube-control-hover)]",
    )}
  >
    <span className="flex size-8 items-center justify-center [&_svg]:size-7" style={{ color: def.color }}>
      {renderLobeIcon(def.icon, 28) ?? <ServerIcon className="size-6" />}
    </span>
    {connected && (
      <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-[var(--qube-success)] text-white ring-2 ring-[var(--qube-canvas)]">
        <CheckIcon className="size-2.5" strokeWidth={3} />
      </span>
    )}
    <span className="pointer-events-none absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
      {def.name}
    </span>
  </button>
);

// ---------------------------------------------------------------------------
// Provider detail page (per provider; back arrow returns to the list).
// ---------------------------------------------------------------------------

const ProviderDetail: FC<{ def: ProviderDef; onBack: () => void }> = ({ def, onBack }) => {
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<ProviderConfig["models"]>([]);
  const [enabled, setEnabled] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [baseUrl, setBaseUrl] = useState(def.baseUrl || "");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const list = loadProviders();
    const existing = list.find((p) => p.id === def.id);
    if (existing) {
      setApiKey(existing.apiKey || "");
      setModels(existing.models || []);
      setEnabled(existing.enabled !== false);
      setBaseUrl(existing.baseURL || def.baseUrl || "");
    } else {
      setEnabled(def.id === "openai");
    }
  }, [def]);

  const persist = useCallback(
    (patch?: Partial<ProviderConfig>) => {
      const list = loadProviders().filter((p) => p.id !== def.id);
      const cfg: ProviderConfig = {
        id: def.id,
        name: def.name,
        apiKey,
        baseURL: baseUrl,
        enabled,
        hasApiKey: !!apiKey,
        models,
        ...(patch || {}),
      } as ProviderConfig;
      list.push(cfg);
      saveProviders(list);
      setSaved(true);
      setTimeout(() => setSaved(false), 1200);
    },
    [def, apiKey, baseUrl, enabled, models],
  );

  const fetchModels = useCallback(async () => {
    setLoadingModels(true);
    try {
      const res = await fetch("/api/providers/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: def.id, apiKey, baseURL: baseUrl }),
      });
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.models)) {
        setModels(
          data.models.map((m: any) => ({
            id: m.id,
            name: m.name || m.id,
            enabled: true,
            reasoning: m.reasoning === true,
          })),
        );
      }
    } catch {}
    setLoadingModels(false);
  }, [def.id, apiKey, baseUrl]);

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col overflow-hidden">
      <PageHeader
        title={def.name}
        subtitle={def.description}
        onBack={onBack}
        actions={
          <Button
            onClick={() => persist()}
            className="h-8 rounded-full bg-[var(--qube-accent)] px-4 text-sm text-white hover:bg-[var(--qube-accent-hover)]"
          >
            {saved ? <CheckIcon className="size-4" /> : "Save"}
          </Button>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8">
        <div className="flex flex-col gap-5 pt-2">
          {def.subscription ? (
            <div className="rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)] p-4">
              <p className="text-sm font-medium text-foreground">Subscription</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {def.id === "chatgpt"
                  ? "Sign in with your ChatGPT account to use your subscription. Manage it in Settings → Providers → Subscriptions."
                  : def.id === "anthropic"
                    ? "Use the Claude API with a key below, or sign in with your Claude subscription from Settings → Providers → Subscriptions."
                    : "Connect your subscription account; API keys can be used instead."}
              </p>
            </div>
          ) : null}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-foreground">API key</span>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-…"
                className="w-full rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-surface)] px-3.5 py-2 pr-9 text-sm text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)]"
              />
              <button
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "Hide key" : "Show key"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showKey ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
              </button>
            </div>
          </label>

          {def.baseUrl !== undefined && (
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-foreground">API endpoint</span>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                className="w-full rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-surface)] px-3.5 py-2 font-mono text-xs text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)]"
              />
            </label>
          )}

          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">Models</span>
              <Button variant="outline" size="sm" onClick={fetchModels} disabled={loadingModels || !apiKey} className="h-7 gap-1.5 rounded-full px-3 text-xs">
                {loadingModels ? <Loader2Icon className="size-3 animate-spin" /> : <RefreshCwIcon className="size-3" />}
                Fetch models
              </Button>
            </div>
            {models.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">Fetch the model list after adding your API key.</p>
            ) : (
              <div className="mt-2 overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)]">
                {models.map((m, i) => (
                  <div key={m.id} className="flex items-center gap-3 border-b border-[var(--qube-border)] px-4 py-2.5 last:border-b-0">
                    <span className="flex size-5 items-center justify-center [&_svg]:size-4 text-muted-foreground">
                      {renderLobeIcon(detectModelIcon(m.id, def.id), 16)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">{m.name}</span>
                    {m.reasoning ? <span className="rounded-full bg-[var(--qube-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--qube-accent-text)]">reasoning</span> : null}
                    <SwitchToggle
                      checked={m.enabled !== false}
                      onCheckedChange={(v) => {
                        const next = [...models];
                        next[i] = { ...m, enabled: v };
                        setModels(next);
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)] px-4 py-3">
            <span className="text-sm font-medium text-foreground">Provider enabled</span>
            <SwitchToggle
              checked={enabled}
              onCheckedChange={(v) => {
                setEnabled(v);
                persist({ enabled: v });
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Custom provider editor — multiple independent custom endpoints.
// ---------------------------------------------------------------------------

const CustomProviderEditor: FC<{ provider: CustomProvider | null; onClose: () => void }> = ({ provider, onClose }) => {
  const isNew = !provider;
  const [name, setName] = useState(provider?.name || "");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl || "");
  const [apiKey, setApiKey] = useState(provider?.apiKey || "");
  const [models, setModels] = useState(provider?.models || []);
  const [modelInput, setModelInput] = useState("");
  const [loadingModels, setLoadingModels] = useState(false);

  const save = () => {
    const cleanName = name.trim() || "Custom provider";
    const id = provider?.id || `custom-${Date.now().toString(36)}`;
    const list = loadCustom().filter((p) => p.id !== (provider?.id ?? id));
    list.push({ id, name: cleanName, baseUrl, apiKey, models });
    saveCustom(list);
    onClose();
  };

  const remove = () => {
    if (!provider) return;
    saveCustom(loadCustom().filter((p) => p.id !== provider.id));
    onClose();
  };

  const fetchModels = async () => {
    setLoadingModels(true);
    try {
      const res = await fetch("/api/providers/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: "custom", apiKey, baseURL: baseUrl }),
      });
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.models)) {
        setModels(data.models.map((m: any) => ({ id: m.id, name: m.name || m.id, enabled: true, reasoning: m.reasoning === true })));
      }
    } catch {}
    setLoadingModels(false);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-[var(--openbot-radius-card)] border border-[var(--qube-border-strong)] bg-[var(--qube-surface)] p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-foreground">{isNew ? "New custom provider" : `Edit ${provider?.name}`}</p>
        {provider && (
          <Button variant="outline" size="sm" onClick={remove} className="h-7 gap-1.5 rounded-full px-3 text-xs text-[var(--qube-danger)]">
            <TrashIcon className="size-3" />
            Delete
          </Button>
        )}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name" className="rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-canvas)] px-3 py-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)]" />
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="API endpoint (OpenAI-compatible)" className="rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-canvas)] px-3 py-2 font-mono text-xs text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)]" />
        <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} type="password" placeholder="API key" className="rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-canvas)] px-3 py-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)] sm:col-span-2" />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input
          value={modelInput}
          onChange={(e) => setModelInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && modelInput.trim()) {
              setModels((prev) => [...prev, { id: modelInput.trim(), name: modelInput.trim(), enabled: true }]);
              setModelInput("");
            }
          }}
          placeholder="Add a model id and press Enter"
          className="min-w-0 flex-1 rounded-xl border border-[var(--qube-border-strong)] bg-[var(--qube-canvas)] px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-[var(--qube-accent)]"
        />
        <Button variant="outline" size="sm" onClick={fetchModels} disabled={loadingModels} className="h-8 shrink-0 gap-1.5 rounded-full px-3 text-xs">
          {loadingModels ? <Loader2Icon className="size-3 animate-spin" /> : <RefreshCwIcon className="size-3" />}
          Fetch
        </Button>
      </div>
      {models.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {models.map((m, i) => (
            <button
              key={m.id}
              onClick={() => setModels((prev) => prev.filter((_, j) => j !== i))}
              title="Remove model"
              className="group inline-flex items-center gap-1 rounded-full bg-[var(--qube-control)] px-2.5 py-1 text-xs text-foreground ring-1 ring-[var(--qube-border)] transition hover:ring-[var(--qube-danger)]"
            >
              {m.name}
              <XGlyph />
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} className="h-8 rounded-full px-3.5">
          Cancel
        </Button>
        <Button onClick={save} size="sm" className="h-8 rounded-full bg-[var(--qube-accent)] px-3.5 text-white hover:bg-[var(--qube-accent-hover)]">
          Save provider
        </Button>
      </div>
    </motion.div>
  );
};

const XGlyph: FC = () => (
  <svg viewBox="0 0 12 12" className="size-2.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" stroke="currentColor" strokeWidth="2" fill="none">
    <path d="M2 2l8 8M10 2l-8 8" />
  </svg>
);

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export const ProvidersPage: FC = () => {
  const router = useRouter();
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [custom, setCustom] = useState<CustomProvider[]>([]);
  const [detail, setDetail] = useState<ProviderDef | null>(null);
  const [editingCustom, setEditingCustom] = useState<CustomProvider | null | undefined>(undefined);

  const refresh = useCallback(() => {
    setProviders(loadProviders());
    setCustom(loadCustom());
  }, []);

  useEffect(() => {
    void (async () => {
      // First run: hydrate the default catalog from the server sync.
      if (!localStorage.getItem(LS_PROVIDERS)) {
        try {
          const res = await fetch("/api/providers/sync");
          const data = await res.json();
          if (Array.isArray(data?.providers) && data.providers.length > 0) {
            saveProviders(data.providers);
            if (data.defaultModelId) localStorage.setItem(LS_DEFAULT_MODEL, data.defaultModelId);
          }
        } catch {}
      }
      refresh();
    })();
    window.addEventListener("qube-providers-changed", refresh);
    window.addEventListener("qube-custom-providers-changed", refresh);
    return () => {
      window.removeEventListener("qube-providers-changed", refresh);
      window.removeEventListener("qube-custom-providers-changed", refresh);
    };
  }, [refresh]);

  const isConnected = useCallback(
    (def: ProviderDef) => {
      const cfg = providers.find((p) => p.id === def.id);
      if (cfg && cfg.enabled !== false && (cfg.apiKey || def.subscription)) return true;
      if (def.id === "chatgpt") {
        const chatgpt = providers.find((p) => p.id === "chatgpt");
        return !!chatgpt?.apiKey || chatgpt?.enabled === true;
      }
      return false;
    },
    [providers],
  );

  const subscriptionDefs = useMemo(() => PROVIDERS.filter((p) => p.subscription), []);
  const connected = useMemo(() => PROVIDERS.filter((p) => isConnected(p)), [isConnected]);
  const others = useMemo(() => PROVIDERS.filter((p) => !p.subscription && !isConnected(p)), [isConnected]);

  if (detail) {
    return <ProviderDetail def={detail} onBack={() => setDetail(null)} />;
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col overflow-hidden">
      <PageHeader title="Providers" subtitle="The AI services that power Qube — API keys and subscriptions" backHref="/" />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10">
        <AnimatePresence initial={false} mode="wait">
          <motion.div key="list" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-6 pt-2">
            {/* Circular subscription components — OpenBot treatment */}
            {subscriptionDefs.length > 0 && (
              <section className="flex flex-col items-start gap-3">
                <div className="flex gap-4">
                  {subscriptionDefs.map((def) => (
                    <ProviderCircle key={def.id} def={def} connected={isConnected(def)} onClick={() => setDetail(def)} />
                  ))}
                </div>
              </section>
            )}

            {/* Connected providers */}
            {connected.length > 0 && (
              <section className="flex flex-col gap-1.5">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Connected</h2>
                <div className="overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)]">
                  {connected.map((def) => (
                    <button
                      key={def.id}
                      onClick={() => setDetail(def)}
                      className="flex w-full items-center gap-3 border-b border-[var(--qube-border)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[var(--qube-control-hover)]"
                    >
                      <span className="flex size-7 items-center justify-center [&_svg]:size-6" style={{ color: def.color }}>
                        {renderLobeIcon(def.icon, 24)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">{def.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{def.description}</span>
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Other providers */}
            <section className="flex flex-col gap-1.5">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Other providers</h2>
              <div className="overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)]">
                {others.map((def) => (
                  <button
                    key={def.id}
                    onClick={() => setDetail(def)}
                    className="flex w-full items-center gap-3 border-b border-[var(--qube-border)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[var(--qube-control-hover)]"
                  >
                    <span className="flex size-7 items-center justify-center [&_svg]:size-6" style={{ color: def.color }}>
                      {renderLobeIcon(def.icon, 24)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{def.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{def.description}</span>
                    </span>
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </section>

            {/* Custom providers */}
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Custom providers</h2>
                {editingCustom === undefined && (
                  <Button variant="outline" size="sm" onClick={() => setEditingCustom(null)} className="h-7 gap-1 rounded-full px-3 text-xs">
                    <PlusIcon className="size-3" />
                    Add
                  </Button>
                )}
              </div>
              {editingCustom !== undefined ? (
                <CustomProviderEditor provider={editingCustom} onClose={() => setEditingCustom(undefined)} />
              ) : custom.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">
                  Add any OpenAI-compatible endpoint — each custom provider has its own name, endpoint, key and models.
                </p>
              ) : (
                <div className="overflow-hidden rounded-[var(--openbot-radius-card)] border border-[var(--qube-border)] bg-[var(--qube-surface)]">
                  {custom.map((cp) => (
                    <button
                      key={cp.id}
                      onClick={() => setEditingCustom(cp)}
                      className="flex w-full items-center gap-3 border-b border-[var(--qube-border)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[var(--qube-control-hover)]"
                    >
                      <span className="flex size-7 items-center justify-center rounded-md bg-[var(--qube-control-active)] text-muted-foreground">
                        <ServerIcon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">{cp.name}</span>
                        <span className="block truncate font-mono text-xs text-muted-foreground">{cp.baseUrl || "no endpoint"}</span>
                      </span>
                      <span className="rounded-full bg-[var(--qube-control-active)] px-2 py-0.5 text-[10px] text-muted-foreground">
                        {cp.models.length} models
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
