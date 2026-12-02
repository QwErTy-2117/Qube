"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRightIcon, CheckIcon, Loader2Icon, MailIcon, SendIcon } from "lucide-react";

import { QubeMascot } from "@/components/mascot/qube-mascot";
import { ProviderMark } from "@/components/providers/provider-mark";
import { TermsPrivacyContent } from "@/components/shared/terms-content";
import { POPULAR_PROVIDERS, type ProviderCatalogEntry } from "@/lib/providers/catalog";
import {
  discoverModels,
  loadProviders,
  saveProviders,
  toProviderModels,
  upsertProvider,
  type ProviderConfig,
} from "@/lib/providers/connections";
import { useSidebarStore } from "@/lib/shell/sidebar-store";
import { cn } from "@/lib/utils";

/**
 * First run.
 *
 * A full-screen flow, not a dialog: the app is not usable yet, so it takes the
 * whole window and gives it back when the user is done. Three questions, each
 * skippable — who you are, which account Qube thinks with, and what it may
 * reach — then it hands over to the tour.
 *
 * Providers reuse the same connection layer as the Providers page (`loadProviders`
 * → `discoverModels` → `saveProviders`), and the apps step points at the same
 * marketplace, so nothing here is a second, divergent setup path.
 */

const ONBOARDING_KEY = "qube-onboarding-completed";
const TERMS_KEY = "qube-terms-accepted";
const TOUR_KEY = "qube-tour-completed";

const STEP_TITLES = ["Welcome", "A model", "Your apps", "Ready"] as const;

const FEATURED = ["openai", "anthropic", "google"] as const;

export function FirstRun({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [terms, setTerms] = useState(false);
  const [showTerms, setShowTerms] = useState(false);

  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [picked, setPicked] = useState<ProviderCatalogEntry | null>(null);
  const [key, setKey] = useState("");
  const [models, setModels] = useState<ProviderConfig["models"]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectedName, setConnectedName] = useState<string | null>(null);

  const featured = useMemo(
    () => FEATURED.map((id) => POPULAR_PROVIDERS.find((entry) => entry.id === id)).filter(Boolean) as ProviderCatalogEntry[],
    [],
  );

  useEffect(() => {
    void loadProviders().then(setProviders).catch(() => setProviders([]));
  }, []);

  const finish = useCallback(
    (options?: { skipTour?: boolean }) => {
      try {
        localStorage.setItem(ONBOARDING_KEY, "true");
        localStorage.setItem(TERMS_KEY, "true");
        if (options?.skipTour) localStorage.setItem(TOUR_KEY, "true");
        localStorage.setItem("qube-user-name", name.trim());
      } catch {}
      // A fresh install starts with the compact rail; the tour expands it.
      try {
        useSidebarStore.getState().setCollapsed(true);
      } catch {}
      onDone();
    },
    [name, onDone],
  );

  const connect = async () => {
    if (!picked) return;
    setBusy("connect");
    setError(null);
    try {
      const baseURL = picked.baseURL || "";
      const found = await discoverModels({ providerId: picked.id, baseURL, apiKey: key.trim() || undefined });
      if (found.length === 0) {
        setError("That key listed no models. Check it and try again.");
        return;
      }
      setModels(toProviderModels(found, true));
      const provider: ProviderConfig = {
        id: picked.id,
        name: picked.name,
        baseURL,
        enabled: true,
        hasApiKey: Boolean(key.trim()),
        apiKey: key.trim() || undefined,
        models: toProviderModels(found, true),
      };
      const next = upsertProvider(providers, provider);
      await saveProviders(next);
      setProviders(next);
      setConnectedName(picked.name);
    } catch (e: any) {
      setError(e?.message || "Could not connect that provider.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center justify-between px-6">
        <span className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
          <QubeMascot size={22} />
          Qube
        </span>
        <span className="text-[12px] text-muted-foreground">
          {STEP_TITLES[step]} · {step + 1}/{STEP_TITLES.length}
        </span>
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-8">
        <div className="w-full max-w-[560px]">
          {step === 0 ? (
            <section className="flex flex-col items-center text-center">
              <div className="mb-4 motion-safe:animate-[qube-firstrun-bob_4.2s_ease-in-out_infinite]">
                <QubeMascot size={104} mood="happy" />
              </div>
              <h1 className="text-[30px] font-semibold leading-tight tracking-tight">Hello. I'm Qube.</h1>
              <p className="mt-2 max-w-[420px] text-[14px] leading-relaxed text-muted-foreground">
                One conversation, one assistant that keeps working in the background. Tell me what you want done and I
                will carry it through — you only hear from me when there is something to say.
              </p>

              <label className="mt-8 flex w-full max-w-[420px] flex-col gap-1 text-left">
                <span className="text-[12px] text-muted-foreground">What should I call you?</span>
                <input
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  className="h-10 rounded-xl border border-border bg-background px-3 text-[14px] outline-none focus:border-foreground/30"
                />
              </label>

              <label className="mt-4 flex max-w-[420px] items-start gap-2.5 text-left">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(event) => setTerms(event.target.checked)}
                  className="mt-0.5 size-3.5 accent-foreground"
                />
                <span className="text-[12px] leading-relaxed text-muted-foreground">
                  I agree to the{" "}
                  <button type="button" onClick={() => setShowTerms((v) => !v)} className="underline underline-offset-2">
                    terms and privacy notice
                  </button>
                  .
                </span>
              </label>

              {showTerms ? (
                <div className="mt-3 max-h-56 w-full max-w-[420px] overflow-y-auto rounded-xl border border-border/70 p-3 text-left text-[12px] leading-relaxed text-muted-foreground">
                  <TermsPrivacyContent />
                </div>
              ) : null}
            </section>
          ) : null}

          {step === 1 ? (
            <section>
              <h2 className="text-[22px] font-semibold tracking-tight">Pick a model</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Qube needs one account to think with. Connect any provider now, or skip and add one later from
                Settings → Providers.
              </p>

              {connectedName ? (
                <p className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-3 py-2.5 text-[13px]">
                  <CheckIcon className="size-4 text-emerald-600" /> {connectedName} is connected. Its models are ready in
                  the chat.
                </p>
              ) : (
                <>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {featured.map((entry) => {
                      const active = picked?.id === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => {
                            setPicked(entry);
                            setModels([]);
                            setError(null);
                          }}
                          aria-pressed={active}
                          className={cn(
                            "flex flex-col items-center gap-2 rounded-xl border p-3 transition-colors",
                            active ? "border-foreground/30 bg-foreground/5" : "border-border/70 hover:bg-foreground/4",
                          )}
                        >
                          <ProviderMark icon={entry.icon} size={26} />
                          <span className="text-[12.5px] font-medium">{entry.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {picked ? (
                    <div className="mt-4 rounded-xl border border-border/70 p-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-[12px] text-muted-foreground">{picked.name} API key</span>
                        <input
                          type="password"
                          value={key}
                          onChange={(event) => setKey(event.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="Paste your key"
                          className="h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-[12.5px] outline-none focus:border-foreground/30"
                        />
                      </label>
                      {error ? <p className="mt-2 text-[12px] text-destructive">{error}</p> : null}
                      <button
                        type="button"
                        onClick={() => void connect()}
                        disabled={busy === "connect" || !key.trim()}
                        className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background disabled:opacity-40"
                      >
                        {busy === "connect" ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
                        Connect
                      </button>
                    </div>
                  ) : (
                    <p className="mt-4 text-[12px] text-muted-foreground">
                      {models.length > 0 ? `${models.length} models found.` : "Choose a provider above to paste its key."}
                    </p>
                  )}
                </>
              )}
            </section>
          ) : null}

          {step === 2 ? (
            <section>
              <h2 className="text-[22px] font-semibold tracking-tight">What may I use?</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Apps are how Qube acts for you — mail, calendar, code, messages. Nothing is connected until you say so,
                and each one can be removed from the Apps page.
              </p>

              <ul className="mt-4 flex flex-col gap-2">
                {[
                  { id: "github", name: "GitHub", body: "Repositories, issues and pull requests through your own GitHub App.", icon: "Github" },
                  { id: "gmail", name: "Gmail", body: "Read, draft and send mail as you.", icon: null },
                  { id: "telegram", name: "Telegram", body: "A bot you own, so results can reach your phone.", icon: null },
                ].map((app) => (
                  <li key={app.id} className="flex items-center gap-3 rounded-xl border border-border/70 p-3">
                    <span className="flex size-6 items-center justify-center text-muted-foreground">
                      {app.icon ? (
                        <ProviderMark icon={app.icon} size={22} />
                      ) : app.id === "gmail" ? (
                        <MailIcon className="size-5" aria-hidden />
                      ) : (
                        <SendIcon className="size-5" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">{app.name}</span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{app.body}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] text-muted-foreground">
                Connect them on the Apps page — it opens with the same catalogue and takes one click per app.
              </p>
            </section>
          ) : null}

          {step === 3 ? (
            <section className="flex flex-col items-center text-center">
              <div className="mb-4 motion-safe:animate-[qube-firstrun-hop_1.6s_ease-in-out_infinite]">
                <QubeMascot size={96} mood="happy" />
              </div>
              <h2 className="text-[24px] font-semibold tracking-tight">That's everything.</h2>
              <p className="mt-2 max-w-[400px] text-[13px] leading-relaxed text-muted-foreground">
                The chat is the whole app: tell Qube what you want, and it works in the background until it is done. A
                short tour points out where things live.
              </p>
            </section>
          ) : null}
        </div>
      </main>

      <footer className="flex h-16 shrink-0 items-center justify-between px-6">
        <div className="flex items-center gap-1.5" aria-hidden>
          {STEP_TITLES.map((title, index) => (
            <span
              key={title}
              className={cn(
                "h-1.5 rounded-full transition-all",
                index === step ? "w-6 bg-foreground" : index < step ? "w-1.5 bg-foreground/50" : "w-1.5 bg-foreground/15",
              )}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((value) => Math.max(0, value - 1))}
              className="h-9 rounded-xl px-3 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
            >
              Back
            </button>
          ) : null}
          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((value) => Math.min(3, value + 1))}
              disabled={step === 0 && !terms}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Continue
              <ArrowRightIcon className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finish()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
            >
              Start
              <ArrowRightIcon className="size-4" />
            </button>
          )}
        </div>
      </footer>

      <style>{`
        @keyframes qube-firstrun-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
        @keyframes qube-firstrun-hop { 0%,100% { transform: translateY(0) } 40% { transform: translateY(-12px) } 70% { transform: translateY(0) } }
        @media (prefers-reduced-motion: reduce) {
          .motion-safe\\:animate-\\[qube-firstrun-bob_4\\.2s_ease-in-out_infinite\\],
          .motion-safe\\:animate-\\[qube-firstrun-hop_1\\.6s_ease-in-out_infinite\\] { animation: none }
        }
      `}</style>
    </div>
  );
}

export const ONBOARDING_STORAGE = {
  completed: ONBOARDING_KEY,
  terms: TERMS_KEY,
  tour: TOUR_KEY,
} as const;
