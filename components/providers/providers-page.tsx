"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CheckIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";

import { PageFrame } from "@/components/pages/page-frame";
import { ProviderMark, UsageCircle } from "@/components/providers/provider-mark";
import {
  POPULAR_PROVIDERS,
  SUBSCRIPTIONS,
  providerById,
  transportNote,
  transportSupported,
  type ProviderCatalogEntry,
  type SubscriptionEntry,
} from "@/lib/providers/catalog";
import {
  customProviderId,
  discoverModels,
  enabledModelCount,
  isConnected,
  loadProviders,
  newProviderDraft,
  saveProviders,
  toProviderModels,
  upsertProvider,
  type ProviderConfig,
} from "@/lib/providers/connections";
import { cn } from "@/lib/utils";

interface UsageReport {
  providerId: string;
  windows: Array<{ label: string; usedPercent: number; resetsAt: number | null }>;
  source: string;
  unavailableReason?: string;
}

const SUBSCRIPTION_IDS = new Set<string>(SUBSCRIPTIONS.map((entry) => entry.id));

function remainingOf(report: UsageReport | undefined): number | null {
  if (!report || report.windows.length === 0) return null;
  const used = Math.max(...report.windows.map((window) => window.usedPercent));
  return Math.max(0, 100 - used);
}

function captionOf(report: UsageReport | undefined): string {
  if (!report) return "Checking…";
  if (report.windows.length === 0) return "Usage unavailable";
  const worst = report.windows.reduce((a, b) => (b.usedPercent > a.usedPercent ? b : a));
  return `${worst.label} · ${Math.round(100 - worst.usedPercent)}% left`;
}

/**
 * Providers: the accounts Qube can think with.
 *
 * The page is deliberately flat — subscriptions first (how much plan is left),
 * then what is connected, then everything else — because the question a user
 * arrives with is "what can Qube use right now", not "which vendor is this".
 */
export function ProvidersPage() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("provider");

  const [providers, setProviders] = useState<ProviderConfig[] | null>(null);
  const [usage, setUsage] = useState<Record<string, UsageReport>>({});
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [customOpen, setCustomOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await loadProviders();
      setProviders(list);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Could not load providers.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const next: Record<string, UsageReport> = {};
      await Promise.all(
        SUBSCRIPTIONS.map(async (entry) => {
          try {
            const res = await fetch(`/api/providers/usage?provider=${entry.id}`, { cache: "no-store" });
            if (!res.ok) return;
            next[entry.id] = (await res.json()) as UsageReport;
          } catch {}
        }),
      );
      if (!cancelled) setUsage(next);
    };
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const list = providers ?? [];
  const byId = useMemo(() => new Map(list.map((entry) => [entry.id, entry])), [list]);

  const openProvider = (id: string) => {
    router.push(`/providers?provider=${encodeURIComponent(id)}`);
  };

  if (selected) {
    const catalog = providerById(selected);
    const subscription = SUBSCRIPTIONS.find((entry) => entry.id === selected);
    return (
      <PageFrame title="Providers" description="Accounts Qube can use.">
        <ProviderDetail
          id={selected}
          catalog={catalog}
          subscription={subscription}
          usage={usage[selected]}
          provider={byId.get(selected)}
          providers={list}
          onBack={() => router.push("/providers")}
          onChanged={refresh}
        />
      </PageFrame>
    );
  }

  const connected = list.filter(isConnected);
  const needle = query.trim().toLowerCase();
  const others = POPULAR_PROVIDERS.filter((entry) => {
    const provider = byId.get(entry.id);
    if (provider && isConnected(provider)) return false;
    if (!needle) return true;
    return `${entry.name} ${entry.description}`.toLowerCase().includes(needle);
  });

  return (
    <PageFrame
      title="Providers"
      description="The accounts Qube thinks with. Connect one and its models appear in the chat's model picker."
      actions={
        <button
          type="button"
          onClick={() => setCustomOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] transition-colors hover:bg-foreground/6"
        >
          <PlusIcon className="size-3.5" />
          Add custom provider
        </button>
      }
    >
      {error ? (
        <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}

      <section aria-label="Subscriptions" className="mb-8">
        <div className="flex flex-wrap gap-2">
          {SUBSCRIPTIONS.map((entry) => {
            const report = usage[entry.id];
            const provider = byId.get(entry.id);
            const connectedSubscription =
              entry.id === "claude" ? (report?.windows.length ?? 0) > 0 : Boolean(provider && isConnected(provider));
            return (
              <UsageCircle
                key={entry.id}
                icon={entry.icon}
                label={entry.name}
                remainingPercent={remainingOf(report)}
                caption={captionOf(report)}
                connected={connectedSubscription}
                onClick={() => openProvider(entry.id)}
              />
            );
          })}
        </div>
      </section>

      <section aria-label="Connected providers" className="mb-8">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Connected</h2>
        {connected.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-[13px] text-muted-foreground">
            Nothing connected yet. Pick a provider below, add its key, and Qube can use its models.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-border/70">
            {connected.map((provider) => {
              const catalog = providerById(provider.id);
              const subscription = SUBSCRIPTION_IDS.has(provider.id);
              return (
                <li key={provider.id} className="border-b border-border/60 last:border-b-0">
                  <ProviderRow
                    name={provider.name}
                    description={`${enabledModelCount(provider)} model${enabledModelCount(provider) === 1 ? "" : "s"} available`}
                    icon={catalog?.icon || "Sparkles"}
                    iconNode={
                      subscription ? (
                        <UsageCircle
                          icon={catalog?.icon || "Sparkles"}
                          label={provider.name}
                          remainingPercent={remainingOf(usage[provider.id])}
                          caption={captionOf(usage[provider.id])}
                          connected
                          size={36}
                          interactive={false}
                        />
                      ) : null
                    }
                    onClick={() => openProvider(provider.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Other providers">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Other providers</h2>
          <label className="relative flex items-center">
            <SearchIcon className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" aria-hidden />
            <span className="sr-only">Search providers</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              className="h-7 w-44 rounded-lg border border-border/70 bg-background pl-7 pr-2 text-[12px] outline-none placeholder:text-muted-foreground/60 focus:border-foreground/25"
            />
          </label>
        </div>
        {others.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-[13px] text-muted-foreground">
            No provider matches “{query.trim()}”.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-border/70">
            {others.map((entry) => (
              <li key={entry.id} className="border-b border-border/60 last:border-b-0">
                <ProviderRow
                  name={entry.name}
                  description={transportNote(entry) || entry.description}
                  icon={entry.icon}
                  muted={!transportSupported(entry)}
                  onClick={() => openProvider(entry.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {customOpen ? (
        <CustomProviderDialog
          onClose={() => setCustomOpen(false)}
          onCreated={async (provider) => {
            const next = upsertProvider(providers ?? [], provider);
            await saveProviders(next);
            setProviders(next);
            setCustomOpen(false);
            router.push(`/providers?provider=${encodeURIComponent(provider.id)}`);
          }}
        />
      ) : null}
    </PageFrame>
  );
}

function ProviderRow({
  name,
  description,
  icon,
  ring,
  iconNode,
  muted,
  onClick,
}: {
  name: string;
  description: string;
  icon: string;
  ring?: number | null;
  /** Replaces the plain mark — the subscription circle uses this. */
  iconNode?: React.ReactNode;
  muted?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/5",
        muted && "opacity-60",
      )}
    >
      {iconNode ?? <ProviderMark icon={icon} size={22} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium leading-tight">{name}</span>
        <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{description}</span>
      </span>
      {typeof ring === "number" ? (
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{Math.round(ring)}%</span>
      ) : null}
      <ArrowUpRightIcon className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

function ProviderDetail({
  id,
  catalog,
  subscription,
  usage,
  provider,
  providers,
  onBack,
  onChanged,
}: {
  id: string;
  catalog?: ProviderCatalogEntry;
  subscription?: SubscriptionEntry;
  usage?: UsageReport;
  provider?: ProviderConfig;
  providers: ProviderConfig[];
  onBack: () => void;
  onChanged: () => Promise<void>;
}) {
  const isSubscription = Boolean(subscription);
  const title = subscription?.name || catalog?.name || provider?.name || id;
  const icon = subscription?.icon || catalog?.icon || "Sparkles";
  const supported = catalog ? transportSupported(catalog) : id.startsWith("custom-");
  const connected = provider ? isConnected(provider) : (usage?.windows.length ?? 0) > 0;

  const [key, setKey] = useState(provider?.apiKey || "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState(provider?.models || []);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setKey(provider?.apiKey || "");
    setModels(provider?.models || []);
    setDirty(false);
  }, [provider?.id, provider?.apiKey, provider?.models]);

  const [baseURL, setBaseURL] = useState(provider?.baseURL || catalog?.baseURL || "");
  useEffect(() => {
    setBaseURL(provider?.baseURL || catalog?.baseURL || "");
  }, [catalog?.baseURL, provider?.baseURL]);

  const persist = useCallback(
    async (patch: Partial<ProviderConfig>) => {
      if (!provider && !catalog) return;
      const next: ProviderConfig = {
        ...(provider ?? newProviderDraft({ id: catalog!.id, name: catalog!.name, baseURL: catalog!.baseURL || "" })),
        ...patch,
      };
      next.enabled = true;
      const list = upsertProvider(providers, next);
      await saveProviders(list);
      await onChanged();
    },
    [catalog, onChanged, provider, providers],
  );

  const findModels = async () => {
    if (!baseURL) {
      setError("This provider needs a base URL before Qube can list its models.");
      return;
    }
    setBusy("models");
    setError(null);
    try {
      const found = await discoverModels({ providerId: id, baseURL, apiKey: key || undefined });
      if (found.length === 0) {
        setError("The provider listed no models for this key.");
        return;
      }
      setModels((current) => {
        const enabled = new Set(current.filter((model) => model.enabled).map((model) => model.id));
        return toProviderModels(found, true).map((model) => ({ ...model, enabled: enabled.size === 0 || enabled.has(model.id) }));
      });
      setDirty(true);
    } catch (e: any) {
      setError(e?.message || "Could not list models.");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      await persist({
        apiKey: key.trim() || undefined,
        baseURL: baseURL.trim() || undefined,
        models,
        hasApiKey: Boolean(key.trim()),
      });
      setDirty(false);
    } catch (e: any) {
      setError(e?.message || "Could not save.");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setError(null);
    try {
      if (provider) {
        await saveProviders(
          providers.map((entry) =>
            entry.id === provider.id ? { ...entry, enabled: false, apiKey: undefined, models: [] } : entry,
          ),
        );
        await onChanged();
      }
    } catch (e: any) {
      setError(e?.message || "Could not disconnect.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          All providers
        </button>
      </div>

      <header className="mb-5 flex items-start gap-3">
        <ProviderMark icon={icon} size={34} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-semibold leading-tight">{title}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {subscription?.description || catalog?.description || "A provider you added by hand."}
          </p>
        </div>
        <span
          className={cn(
            "mt-1 shrink-0 rounded-full px-2 py-1 text-[11px] font-medium",
            connected ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400" : "bg-foreground/6 text-muted-foreground",
          )}
        >
          {connected ? "Connected" : "Not connected"}
        </span>
      </header>

      {error ? (
        <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}

      {isSubscription ? (
        <section className="mb-6 rounded-xl border border-border/70 p-4">
          <h3 className="text-[13px] font-medium">Plan allowance</h3>
          {usage && usage.windows.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-2">
              {usage.windows.map((window) => (
                <li key={window.label}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span>{window.label}</span>
                    <span className="tabular-nums text-muted-foreground">{Math.round(100 - window.usedPercent)}% left</span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        window.usedPercent >= 85 ? "bg-destructive/70" : window.usedPercent >= 60 ? "bg-amber-500/70" : "bg-foreground/40",
                      )}
                      style={{ width: `${Math.max(2, Math.round(window.usedPercent))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              {usage?.unavailableReason || "Qube cannot read this plan's allowance."}
            </p>
          )}
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            {id === "chatgpt"
              ? "Sign in through Settings → Model → OpenAI subscription to use this plan in the chat."
              : "Read from your own Claude Code login on this machine. Qube never stores or refreshes the token."}
          </p>
        </section>
      ) : null}

      {!supported ? (
        <section className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <h3 className="text-[13px] font-medium">Not connectable yet</h3>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
            {transportNote(catalog!) || "This provider needs an adapter Qube does not have yet."} Until then its row is
            listed for completeness rather than offering a connection that would fail.
          </p>
        </section>
      ) : (
        <>
          <section className="mb-6 rounded-xl border border-border/70 p-4">
            <h3 className="text-[13px] font-medium">API key</h3>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              Stored on this computer and used only for your own requests.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="password"
                value={key}
                onChange={(event) => {
                  setKey(event.target.value);
                  setDirty(true);
                }}
                placeholder="sk-…"
                autoComplete="off"
                spellCheck={false}
                aria-label={`${title} API key`}
                className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 font-mono text-[12.5px] outline-none focus:border-foreground/30"
              />
              {catalog?.keyUrl ? (
                <a
                  href={catalog.keyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 rounded-lg px-2 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
                >
                  Get a key
                </a>
              ) : null}
            </div>
            <label className="mt-2 flex flex-col gap-1">
              <span className="text-[11.5px] text-muted-foreground">Base URL</span>
              <input
                value={baseURL}
                onChange={(event) => {
                  setBaseURL(event.target.value);
                  setDirty(true);
                }}
                aria-label="Base URL"
                spellCheck={false}
                placeholder="https://api.example.com/v1"
                className="h-8 w-full rounded-lg border border-border bg-background px-2 font-mono text-[11.5px] outline-none focus:border-foreground/30"
              />
            </label>
          </section>

          <section className="mb-6 rounded-xl border border-border/70 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-medium">Models</h3>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  {models.length === 0 ? "None found yet." : `${models.filter((m) => m.enabled).length} of ${models.length} on`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void findModels()}
                disabled={busy === "models"}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12.5px] transition-colors hover:bg-foreground/6 disabled:opacity-50"
              >
                {busy === "models" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
                Find models
              </button>
            </div>
            {models.length > 0 ? (
              <ul className="mt-3 max-h-64 overflow-y-auto">
                {models.map((model) => (
                  <li key={model.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 hover:bg-foreground/5">
                      <input
                        type="checkbox"
                        checked={model.enabled}
                        onChange={(event) => {
                          setModels((current) =>
                            current.map((entry) =>
                              entry.id === model.id ? { ...entry, enabled: event.target.checked } : entry,
                            ),
                          );
                          setDirty(true);
                        }}
                        className="size-3.5 accent-foreground"
                      />
                      <span className="min-w-0 flex-1 truncate text-[12.5px]">{model.name}</span>
                      {model.reasoning ? (
                        <span className="shrink-0 rounded bg-foreground/6 px-1 py-0.5 text-[10px] text-muted-foreground">
                          reasoning
                        </span>
                      ) : null}
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <div className="flex items-center justify-between gap-3">
            <div>
              {provider ? (
                <button
                  type="button"
                  onClick={() => void disconnect()}
                  disabled={busy === "disconnect"}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] text-destructive transition-colors hover:bg-destructive/8 disabled:opacity-50"
                >
                  <Trash2Icon className="size-3.5" />
                  Disconnect
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy === "save"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy === "save" ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}
              {dirty ? "Save changes" : "Save"}
            </button>
          </div>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Custom provider                                                     */
/* ------------------------------------------------------------------ */

function CustomProviderDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (provider: ProviderConfig) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<ReturnType<typeof toProviderModels>>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const findModels = async () => {
    setBusy("models");
    setError(null);
    try {
      const found = await discoverModels({ providerId: customProviderId(name), baseURL, apiKey });
      if (found.length === 0) {
        setError("That endpoint listed no models. Check the base URL and key.");
        return;
      }
      setModels(toProviderModels(found, true));
    } catch (e: any) {
      setError(e?.message || "Could not list models.");
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    const trimmedName = name.trim();
    const trimmedURL = baseURL.trim();
    if (!trimmedName || !trimmedURL) {
      setError("A name and a base URL are required.");
      return;
    }
    setBusy("create");
    setError(null);
    try {
      const provider = newProviderDraft({
        id: customProviderId(trimmedName),
        name: trimmedName,
        baseURL: trimmedURL,
        apiKey,
      });
      provider.enabled = true;
      provider.hasApiKey = Boolean(apiKey.trim());
      provider.models = models.length > 0 ? models : [];
      if (provider.models.length === 0) {
        const found = await discoverModels({ providerId: provider.id, baseURL: trimmedURL, apiKey });
        provider.models = toProviderModels(found, true);
      }
      await onCreated(provider);
    } catch (e: any) {
      setError(e?.message || "Could not add the provider.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-[460px] rounded-2xl border border-border bg-background p-5 shadow-2xl">
        <h2 className="text-[16px] font-semibold">Add a custom provider</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
          Any endpoint that speaks the OpenAI API — a proxy, a gateway, or a model you run yourself.
        </p>

        <div className="mt-4 flex flex-col gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="My gateway"
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-[13px] outline-none focus:border-foreground/30"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Base URL</span>
            <input
              value={baseURL}
              onChange={(event) => setBaseURL(event.target.value)}
              placeholder="https://api.example.com/v1"
              spellCheck={false}
              className="h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-[12.5px] outline-none focus:border-foreground/30"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">API key</span>
            <input
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              type="password"
              autoComplete="off"
              placeholder="Optional for local endpoints"
              className="h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-[12.5px] outline-none focus:border-foreground/30"
            />
          </label>
        </div>

        {error ? <p className="mt-3 text-[12.5px] text-destructive">{error}</p> : null}

        {models.length > 0 ? (
          <p className="mt-3 text-[12px] text-muted-foreground">
            Found {models.length} model{models.length === 1 ? "" : "s"}. All are on; you can trim them on the provider page.
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void findModels()}
            disabled={busy === "models" || !baseURL.trim()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12.5px] transition-colors hover:bg-foreground/6 disabled:opacity-40"
          >
            {busy === "models" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Find models
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg px-3 text-[12.5px] text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void create()}
              disabled={busy === "create"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy === "create" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
              Add provider
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
