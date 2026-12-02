"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftIcon,
  CheckIcon,
  Loader2Icon,
  MessageCircleIcon,
  SearchIcon,
  SendIcon,
  ShieldCheckIcon,
} from "lucide-react";

import { PageFrame } from "@/components/pages/page-frame";
import { ProviderMark } from "@/components/providers/provider-mark";
import {
  APP_CATEGORIES,
  LOCAL_APPS,
  categoryFor,
  isComposioAppHidden,
  localApp,
  type AppCategory,
} from "@/lib/apps/catalog";
import { isDesktopApp, openConnectorAuth } from "@/lib/connectors/oauth";
import { cn } from "@/lib/utils";

interface ConnectorDisplay {
  id: string;
  name: string;
  description: string;
  icon: string;
  hasIcon: boolean;
  connected: boolean;
}

type Transport = "composio" | "github" | "telegram" | "whatsapp";

interface AppEntry {
  id: string;
  name: string;
  description: string;
  category: AppCategory;
  transport: Transport;
  connected: boolean;
  /** A Composio-hosted logo. Local apps draw their mark instead. */
  logo?: string;
  abilities?: string[];
}

function localMark(id: string) {
  if (id === "github") return <ProviderMark icon="Github" size={22} />;
  if (id === "telegram") return <SendIcon className="size-5" aria-hidden />;
  return <MessageCircleIcon className="size-5" aria-hidden />;
}

/**
 * Apps: one marketplace for everything Qube can reach.
 *
 * Three kinds of connection live here and the page does not pretend otherwise:
 * Composio toolkits (the long tail), the GitHub App Qube owns end-to-end, and
 * the messaging transports that must run in this process. Composio's GitHub,
 * Telegram and WhatsApp copies are hidden so there is exactly one of each.
 */
export function AppsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("app");

  const [composio, setComposio] = useState<ConnectorDisplay[] | null>(null);
  const [github, setGithub] = useState<{ connected: boolean; login?: string } | null>(null);
  const [telegram, setTelegram] = useState<{ connected: boolean; username?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<AppCategory | "All">("All");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [listRes, githubRes, telegramRes] = await Promise.all([
        fetch("/api/connectors/list", { cache: "no-store" }).catch(() => null),
        fetch("/api/apps/github", { cache: "no-store" }).catch(() => null),
        fetch("/api/apps/telegram", { cache: "no-store" }).catch(() => null),
      ]);
      if (listRes?.ok) {
        const data = (await listRes.json()) as { connectors?: ConnectorDisplay[] };
        setComposio(Array.isArray(data.connectors) ? data.connectors : []);
      } else {
        setComposio([]);
      }
      if (githubRes?.ok) {
        const data = (await githubRes.json()) as { status?: { connected: boolean; login?: string } };
        setGithub(data.status ?? { connected: false });
      }
      if (telegramRes?.ok) {
        const data = (await telegramRes.json()) as { status?: { connected: boolean; username?: string } };
        setTelegram(data.status ?? { connected: false });
      }
    } catch (e: any) {
      setError(e?.message || "Could not load your apps.");
      setComposio([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const entries = useMemo<AppEntry[]>(() => {
    const locals: AppEntry[] = LOCAL_APPS.map((app) => ({
      id: app.id,
      name: app.name,
      description: app.description,
      category: app.category,
      transport: app.id,
      connected: app.id === "github" ? Boolean(github?.connected) : app.id === "telegram" ? Boolean(telegram?.connected) : false,
      abilities: app.abilities,
    }));
    const remote: AppEntry[] = (composio ?? [])
      .filter((connector) => connector && connector.id && !isComposioAppHidden(connector.id))
      .map((connector) => ({
        id: connector.id,
        name: connector.name,
        description: connector.description,
        category: categoryFor(connector.id, connector.name),
        transport: "composio" as const,
        connected: connector.connected,
        logo: connector.hasIcon ? connector.icon : undefined,
      }));
    return [...locals, ...remote];
  }, [composio, github, telegram]);

  const needle = query.trim().toLowerCase();
  const shown = entries.filter((entry) => {
    if (category !== "All" && entry.category !== category) return false;
    if (!needle) return true;
    return `${entry.name} ${entry.description}`.toLowerCase().includes(needle);
  });

  const connectedCount = entries.filter((entry) => entry.connected).length;

  if (selected) {
    const entry = entries.find((candidate) => candidate.id === selected);
    return (
      <PageFrame title="Apps" description="The services Qube can use for you.">
        {entry ? (
          <AppDetail entry={entry} onBack={() => router.push("/apps")} onChanged={refresh} />
        ) : (
          <p className="text-[13px] text-muted-foreground">That app is not in the marketplace.</p>
        )}
      </PageFrame>
    );
  }

  return (
    <PageFrame
      title="Apps"
      description={
        connectedCount > 0
          ? `${connectedCount} connected. Connect another and its actions appear in the conversation.`
          : "Connect a service and Qube can act in it for you."
      }
    >
      {error ? (
        <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative flex items-center">
          <SearchIcon className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden />
          <span className="sr-only">Search apps</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search apps"
            className="h-8 w-56 rounded-lg border border-border/70 bg-background pl-8 pr-2.5 text-[12.5px] outline-none placeholder:text-muted-foreground/60 focus:border-foreground/25"
          />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          {(["All", ...APP_CATEGORIES] as const).map((name) => {
            const active = category === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => setCategory(name)}
                aria-pressed={active}
                className={cn(
                  "h-7 rounded-full px-2.5 text-[12px] transition-colors",
                  active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-foreground/6 hover:text-foreground",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>

      {composio === null ? (
        <div className="flex items-center gap-2 py-10 text-[13px] text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" /> Loading the marketplace…
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/70 px-4 py-10 text-center text-[13px] text-muted-foreground">
          No app matches{needle ? ` “${query.trim()}”` : ""}.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((entry) => (
            <li key={`${entry.transport}:${entry.id}`}>
              <button
                type="button"
                onClick={() => router.push(`/apps?app=${encodeURIComponent(entry.id)}`)}
                className="group flex h-full w-full items-start gap-3 rounded-xl border border-border/70 bg-background p-3 text-left transition-colors hover:border-foreground/20 hover:bg-foreground/[0.03]"
              >
                <AppMark entry={entry} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-medium leading-tight">{entry.name}</span>
                    {entry.connected ? (
                      <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" aria-label="Connected" />
                    ) : null}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground">
                    {entry.description}
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground/70">{entry.category}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </PageFrame>
  );
}

function AppMark({ entry }: { entry: AppEntry }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-muted/30">
      {entry.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={entry.logo} alt="" className="size-6 object-contain" />
      ) : (
        localMark(entry.id)
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

function AppDetail({
  entry,
  onBack,
  onChanged,
}: {
  entry: AppEntry;
  onBack: () => void;
  onChanged: () => Promise<void>;
}) {
  return (
    <>
      <div className="mb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          All apps
        </button>
      </div>

      <header className="mb-5 flex items-start gap-3">
        <AppMark entry={entry} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-semibold leading-tight">{entry.name}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{entry.description}</p>
        </div>
        <span
          className={cn(
            "mt-1 shrink-0 rounded-full px-2 py-1 text-[11px] font-medium",
            entry.connected ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400" : "bg-foreground/6 text-muted-foreground",
          )}
        >
          {entry.connected ? "Connected" : "Not connected"}
        </span>
      </header>

      {entry.abilities && entry.abilities.length > 0 ? (
        <section className="mb-5 rounded-xl border border-border/70 p-4">
          <h3 className="text-[13px] font-medium">What Qube can do</h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {entry.abilities.map((ability) => (
              <li key={ability} className="flex items-start gap-2 text-[12.5px] leading-snug text-muted-foreground">
                <ShieldCheckIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
                {ability}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {entry.transport === "composio" ? <ComposioConnection entry={entry} onChanged={onChanged} /> : null}
      {entry.transport === "github" ? <GitHubConnection entry={entry} onChanged={onChanged} /> : null}
      {entry.transport === "telegram" ? <TelegramConnection entry={entry} onChanged={onChanged} /> : null}
      {entry.transport === "whatsapp" ? <WhatsAppConnection entry={entry} onChanged={onChanged} /> : null}
    </>
  );
}

function WhatsAppConnection({ entry, onChanged }: { entry: AppEntry; onChanged: () => Promise<void> }) {
  const [status, setStatus] = useState<{ connected: boolean; phone?: string; reason?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/apps/whatsapp", { cache: "no-store" });
      const data = (await res.json()) as { status?: { connected: boolean; phone?: string; reason?: string } };
      setStatus(data.status ?? { connected: false });
    } catch {
      setStatus({ connected: false, reason: "The bridge is not answering." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (action: "connect" | "disconnect") => {
    setBusy(action);
    try {
      await fetch("/api/apps/whatsapp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await load();
      await onChanged();
    } catch {} finally {
      setBusy(null);
    }
  };

  const connected = status?.connected === true || entry.connected;

  return (
    <section className="rounded-xl border border-border/70 p-4">
      <h3 className="text-[13px] font-medium">Connection</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {connected
          ? "A local bridge is holding this WhatsApp session, so finished work can reach your phone."
          : status?.reason ||
            "WhatsApp needs a local messaging bridge to keep a session and deliver messages. Set QUBE_WHATSAPP_BRIDGE_URL to one you run."}
      </p>
      <ConnectionActions
        connected={connected}
        busy={busy}
        onConnect={() => void act("connect")}
        onDisconnect={() => void act("disconnect")}
        connectLabel="Pair WhatsApp"
      />
    </section>
  );
}

function ConnectionActions({
  connected,
  busy,
  onConnect,
  onDisconnect,
  connectLabel = "Connect",
}: {
  connected: boolean;
  busy: string | null;
  onConnect?: () => void;
  onDisconnect?: () => void;
  connectLabel?: string;
}) {
  return (
    <div className="mt-3 flex items-center gap-2">
      {connected ? (
        <button
          type="button"
          onClick={onDisconnect}
          disabled={busy === "disconnect"}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] transition-colors hover:bg-foreground/6 disabled:opacity-50"
        >
          {busy === "disconnect" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
          Disconnect
        </button>
      ) : (
        <button
          type="button"
          onClick={onConnect}
          disabled={busy === "connect"}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy === "connect" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
          {connectLabel}
        </button>
      )}
    </div>
  );
}

function ComposioConnection({ entry, onChanged }: { entry: AppEntry; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy("connect");
    setError(null);
    try {
      const res = await fetch("/api/connectors/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectorId: entry.id, desktop: isDesktopApp() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.redirectUrl) throw new Error(data?.error || "Could not start the connection.");
      await openConnectorAuth(data.redirectUrl);

      // The browser finishes the OAuth; wait for the toolkit to appear.
      const started = Date.now();
      while (Date.now() - started < 120_000) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        const status = await fetch(`/api/connectors/status?connectorId=${encodeURIComponent(entry.id)}`, {
          cache: "no-store",
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (Array.isArray(status?.connected) && status.connected.length > 0) break;
      }
      await onChanged();
    } catch (e: any) {
      setError(e?.message || "Could not connect.");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setError(null);
    try {
      await fetch("/api/connectors/disconnect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectorId: entry.id }),
      });
      await onChanged();
    } catch (e: any) {
      setError(e?.message || "Could not disconnect.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-xl border border-border/70 p-4">
      <h3 className="text-[13px] font-medium">Connection</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        Connecting opens {entry.name} in your browser. Qube receives only the access it needs for the actions you ask
        for, and can be disconnected at any time.
      </p>
      {error ? <p className="mt-2 text-[12.5px] text-destructive">{error}</p> : null}
      <ConnectionActions connected={entry.connected} busy={busy} onConnect={() => void connect()} onDisconnect={() => void disconnect()} />
    </section>
  );
}

function GitHubConnection({ entry, onChanged }: { entry: AppEntry; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<{ userCode: string; verificationUri: string; interval: number; deviceCode: string } | null>(
    null,
  );
  const polling = useRef(false);

  useEffect(() => {
    return () => {
      polling.current = false;
    };
  }, []);

  const poll = useCallback(
    async (deviceCode: string, interval: number) => {
      polling.current = true;
      const started = Date.now();
      while (polling.current && Date.now() - started < 15 * 60_000) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(5, interval) * 1000));
        if (!polling.current) return;
        try {
          const res = await fetch("/api/apps/github", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "poll", deviceCode }),
          });
          const data = await res.json().catch(() => null);
          const status = data?.poll?.status;
          if (status === "connected") {
            setDevice(null);
            await onChanged();
            return;
          }
          if (status === "expired" || status === "error") {
            setDevice(null);
            setError(data?.poll?.message || "The code expired. Start again.");
            return;
          }
        } catch {}
      }
      polling.current = false;
    },
    [onChanged],
  );

  const connect = async () => {
    setBusy("connect");
    setError(null);
    try {
      const res = await fetch("/api/apps/github", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.start) throw new Error(data?.error || "Could not start the GitHub sign-in.");
      setDevice({
        userCode: data.start.userCode,
        verificationUri: data.start.verificationUri,
        interval: data.start.interval,
        deviceCode: data.start.deviceCode,
      });
      void poll(data.start.deviceCode, data.start.interval);
    } catch (e: any) {
      setError(e?.message || "Could not start the GitHub sign-in.");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setError(null);
    polling.current = false;
    try {
      await fetch("/api/apps/github", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      await onChanged();
    } catch (e: any) {
      setError(e?.message || "Could not disconnect.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-xl border border-border/70 p-4">
      <h3 className="text-[13px] font-medium">Connection</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        Qube uses its own GitHub App: GitHub shows you a short code, you approve it once, and the token stays on this
        computer.
      </p>

      {device ? (
        <div className="mt-3 rounded-lg border border-border/70 bg-muted/30 p-3">
          <p className="text-[12px] text-muted-foreground">Enter this code on GitHub:</p>
          <p className="mt-1 font-mono text-[20px] font-semibold tracking-[0.2em]">{device.userCode}</p>
          <a
            href={device.verificationUri}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-[12.5px] underline underline-offset-2"
          >
            {device.verificationUri}
          </a>
          <p className="mt-2 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <Loader2Icon className="size-3.5 animate-spin" /> Waiting for approval…
          </p>
        </div>
      ) : null}

      {error ? <p className="mt-2 text-[12.5px] text-destructive">{error}</p> : null}
      <ConnectionActions
        connected={entry.connected}
        busy={busy}
        onConnect={() => void connect()}
        onDisconnect={() => void disconnect()}
        connectLabel={device ? "Start again" : "Connect GitHub"}
      />
    </section>
  );
}

function TelegramConnection({ entry, onChanged }: { entry: AppEntry; onChanged: () => Promise<void> }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  const connect = async () => {
    setBusy("connect");
    setError(null);
    try {
      const res = await fetch("/api/apps/telegram", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Telegram rejected the token.");
      setUsername(data.status?.username ?? null);
      setToken("");
      await onChanged();
    } catch (e: any) {
      setError(e?.message || "Could not connect Telegram.");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setError(null);
    try {
      await fetch("/api/apps/telegram", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      setUsername(null);
      await onChanged();
    } catch (e: any) {
      setError(e?.message || "Could not disconnect.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-xl border border-border/70 p-4">
      <h3 className="text-[13px] font-medium">Bot token</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        Create a bot with @BotFather, paste its token, then send the bot one message so it can reply to you.
      </p>
      {username ? (
        <p className="mt-2 flex items-center gap-1.5 text-[12.5px]">
          <CheckIcon className="size-3.5 text-emerald-600" /> Connected as @{username}
        </p>
      ) : (
        <input
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="123456789:AA…"
          autoComplete="off"
          spellCheck={false}
          aria-label="Telegram bot token"
          className="mt-2 h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-[12.5px] outline-none focus:border-foreground/30"
        />
      )}
      {error ? <p className="mt-2 text-[12.5px] text-destructive">{error}</p> : null}
      <ConnectionActions
        connected={entry.connected || Boolean(username)}
        busy={busy}
        onConnect={() => void connect()}
        onDisconnect={() => void disconnect()}
        connectLabel={token.trim() ? "Connect Telegram" : "Paste a token first"}
      />
    </section>
  );
}
