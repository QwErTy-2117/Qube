"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  GlobeIcon,
  KeyRound,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UserRound,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmGroup } from "@/components/shared/confirm-group";
import { VaultCardArtworkPicker } from "@/components/shared/vault-card-artwork-picker";
import { gentleSpring } from "@/components/ui/kanban-board";
import { cn } from "@/lib/utils";
import { CARD_ARTWORK_JPEG_PREFIX, vaultCardArtworkUrl } from "@/lib/vault/card-artwork";
import {
  API_KEY_NAME_PATTERN,
  parseVaultExpiry,
  vaultExpiryText,
  type VaultCardSummary,
  type VaultItemKind,
  type VaultItemSummary,
  type VaultSaveInput,
  type VaultSecretField,
  type VaultState,
} from "@/lib/vault/types";

/**
 * Vault tab: the local secret store.
 *
 * Cards live in a full-width rounded container as credit-card-proportioned
 * tiles (85.6 × 53.98 mm ≈ 1.586:1); the dashed "Add card" tile always sits
 * after the saved cards. Everything else (logins, API keys, contacts) is a
 * compact list with hover edit/delete, matching the Tasks tab's to-do rows.
 *
 * Secrets are never listed by value: the API returns only last4 / has-secret
 * markers, and the editor reveals one value on demand through /api/vault.
 */

const CARD_ASPECT = "aspect-[1.586/1]";
const CARD_WIDTH = "w-[240px]";

const BRAND_LABEL: Record<VaultCardSummary["brand"] & string, string> = {
  visa: "VISA",
  mastercard: "MC",
  amex: "AMEX",
  discover: "DISC",
};

const KIND_LABEL: Record<VaultItemKind, string> = {
  card: "card",
  login: "login",
  apiKey: "API key",
  contact: "contact",
};

type CardDraft = {
  kind: "card";
  label: string;
  nameOnCard: string;
  number: string;
  expiry: string;
  securityCode: string;
  artwork?: string | null;
};
type LoginDraft = {
  kind: "login";
  website: string;
  username: string;
  password: string;
  twoStepKey: string;
  notes: string;
};
type ApiKeyDraft = { kind: "apiKey"; name: string; key: string; notes: string };
type ContactDraft = {
  kind: "contact";
  label: string;
  fullName: string;
  address: string;
  address2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
  email: string;
};
type Draft = CardDraft | LoginDraft | ApiKeyDraft | ContactDraft;

function draftOf(kind: VaultItemKind, item: VaultItemSummary | null): Draft {
  if (kind === "card") {
    const card = item?.kind === "card" ? item : null;
    return {
      kind: "card",
      label: card?.label ?? "",
      nameOnCard: card?.nameOnCard ?? "",
      number: "",
      expiry: card ? vaultExpiryText(card.expMonth, card.expYear) : "",
      securityCode: "",
    };
  }
  if (kind === "login") {
    const login = item?.kind === "login" ? item : null;
    return {
      kind: "login",
      website: login?.website ?? "",
      username: login?.username ?? "",
      password: "",
      twoStepKey: "",
      notes: login?.notes ?? "",
    };
  }
  if (kind === "apiKey") {
    const key = item?.kind === "apiKey" ? item : null;
    return { kind: "apiKey", name: key?.name ?? "", key: "", notes: key?.notes ?? "" };
  }
  const contact = item?.kind === "contact" ? item : null;
  return {
    kind: "contact",
    label: contact?.label ?? "",
    fullName: contact?.fullName ?? "",
    address: contact?.address ?? "",
    address2: contact?.address2 ?? "",
    city: contact?.city ?? "",
    region: contact?.region ?? "",
    postalCode: contact?.postalCode ?? "",
    country: contact?.country ?? "",
    phone: contact?.phone ?? "",
    email: contact?.email ?? "",
  };
}

function draftReady(draft: Draft, item: VaultItemSummary | null): boolean {
  if (draft.kind === "card") {
    const digits = draft.number.replace(/\D/gu, "");
    const numberReady = digits.length >= 12 || (digits === "" && item?.kind === "card");
    const code = draft.securityCode.trim();
    const codeReady = code === "" || /^\d{3,4}$/u.test(code);
    return numberReady && codeReady && parseVaultExpiry(draft.expiry) !== null;
  }
  if (draft.kind === "login") {
    return (
      draft.website.trim() !== "" &&
      (draft.password !== "" || (item?.kind === "login" && item.hasPassword))
    );
  }
  if (draft.kind === "apiKey") {
    return (
      API_KEY_NAME_PATTERN.test(draft.name.trim()) &&
      (draft.key.trim() !== "" || (item?.kind === "apiKey" && item.hasKey))
    );
  }
  return [draft.fullName, draft.address, draft.phone, draft.email].some(
    (value) => value.trim() !== "",
  );
}

function saveInputOf(draft: Draft, item: VaultItemSummary | null): VaultSaveInput {
  if (draft.kind === "card") {
    const expiry = parseVaultExpiry(draft.expiry) ?? { month: 0, year: 0 };
    const digits = draft.number.replace(/\D/gu, "");
    const code = draft.securityCode.trim();
    return {
      kind: "card",
      id: item?.id ?? null,
      label: draft.label.trim(),
      nameOnCard: draft.nameOnCard.trim(),
      expMonth: expiry.month,
      expYear: expiry.year,
      billingContactId: item?.kind === "card" ? item.billingContactId : null,
      number: digits === "" ? null : digits,
      securityCode: code === "" ? null : code,
      fillSites: item?.kind === "card" ? item.fillSites : [],
      ...(draft.artwork === undefined ? {} : { artwork: draft.artwork }),
    };
  }
  if (draft.kind === "login") {
    return {
      kind: "login",
      id: item?.id ?? null,
      website: draft.website.trim(),
      username: draft.username.trim(),
      notes: draft.notes,
      password: draft.password === "" ? null : draft.password,
      ...(draft.twoStepKey.trim() === "" ? {} : { twoStepKey: draft.twoStepKey.trim() }),
    };
  }
  if (draft.kind === "apiKey") {
    return {
      kind: "apiKey",
      id: item?.id ?? null,
      name: draft.name.trim(),
      notes: draft.notes,
      key: draft.key.trim() === "" ? null : draft.key.trim(),
    };
  }
  return {
    kind: "contact",
    id: item?.id ?? null,
    label: draft.label.trim(),
    fullName: draft.fullName.trim(),
    address: draft.address.trim(),
    address2: draft.address2.trim(),
    city: draft.city.trim(),
    region: draft.region.trim(),
    postalCode: draft.postalCode.trim(),
    country: draft.country.trim().toUpperCase(),
    phone: draft.phone.trim(),
    email: draft.email.trim(),
  };
}

function itemTitle(item: VaultItemSummary): string {
  if (item.kind === "login") return item.website || "Login";
  if (item.kind === "card") return item.label || `•••• ${item.last4}`;
  if (item.kind === "apiKey") return item.name;
  return item.label || item.fullName || "Contact";
}

function itemSubtitle(item: VaultItemSummary): string {
  if (item.kind === "login") return item.username || "No username";
  if (item.kind === "card")
    return `•••• ${item.last4} · ${vaultExpiryText(item.expMonth, item.expYear)}`;
  if (item.kind === "apiKey") return item.notes || "API key";
  return [item.city, item.country].filter(Boolean).join(", ") || item.email || item.phone || "Contact";
}

function CardTile({ card, onEdit }: { card: VaultCardSummary; onEdit: () => void }) {
  const artworkUrl = card.hasArtwork ? vaultCardArtworkUrl(card.id, card.updatedAt) : null;
  const [failedArtwork, setFailedArtwork] = useState<string | null>(null);
  const showArtwork = artworkUrl !== null && failedArtwork !== artworkUrl;

  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Edit ${itemTitle(card)}`}
      className={cn(
        CARD_ASPECT,
        CARD_WIDTH,
        "relative flex shrink-0 flex-col justify-between overflow-hidden rounded-2xl border border-border bg-background p-4 text-left transition hover:bg-muted/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      )}
    >
      {showArtwork ? (
        <>
          <img
            src={artworkUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full bg-neutral-950 object-contain"
            onError={() => setFailedArtwork(artworkUrl)}
          />
          <span className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2 rounded-lg bg-black/80 px-2.5 py-1 text-[11px] font-medium text-white">
            <span className="truncate">{card.label || "Card"}</span>
            <span className="shrink-0 font-mono">•••• {card.last4}</span>
          </span>
        </>
      ) : (
        <>
          <span className="flex items-start justify-between gap-2">
            <span className="truncate text-[13px] font-semibold text-foreground">{card.label || "Card"}</span>
            {card.brand ? (
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                {BRAND_LABEL[card.brand]}
              </span>
            ) : (
              <CreditCard className="size-4 shrink-0 text-muted-foreground/60" />
            )}
          </span>
          <span className="font-mono text-sm tracking-[0.18em] text-muted-foreground">•••• {card.last4}</span>
          <span className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground/80">
            <span className="truncate">{card.nameOnCard || "—"}</span>
            <span className="shrink-0">{vaultExpiryText(card.expMonth, card.expYear)}</span>
          </span>
        </>
      )}
    </button>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs font-semibold">{label}</Label>
      {children}
    </div>
  );
}

/** Password-style input with a reveal toggle; reveals a saved value on demand. */
function SecretInput({
  value,
  onChange,
  saved,
  onReveal,
  placeholder,
  inputMode,
}: {
  value: string;
  onChange: (value: string) => void;
  saved: boolean;
  onReveal: () => Promise<string>;
  placeholder?: string;
  inputMode?: "numeric";
}) {
  const [shown, setShown] = useState(false);
  const [revealing, setRevealing] = useState(false);

  const toggle = async () => {
    if (shown) {
      setShown(false);
      return;
    }
    if (saved && value === "") {
      setRevealing(true);
      try {
        const revealed = await onReveal();
        if (revealed) onChange(revealed);
      } finally {
        setRevealing(false);
      }
    }
    setShown(true);
  };

  return (
    <div className="relative">
      <Input
        type={shown ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        autoComplete="off"
        spellCheck={false}
        className="h-9 rounded-xl pr-9"
      />
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={shown ? "Hide value" : "Show value"}
        className="absolute end-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        {revealing ? (
          <Loader2Icon className="size-3.5 animate-spin" />
        ) : shown ? (
          <EyeOff className="size-3.5" />
        ) : (
          <Eye className="size-3.5" />
        )}
      </button>
    </div>
  );
}

export function VaultTab() {
  const [state, setState] = useState<VaultState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ kind: VaultItemKind; item: VaultItemSummary | null } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [preparingArtwork, setPreparingArtwork] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/vault", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | (VaultState & { error?: string })
        | null;
      if (!res.ok || !data) {
        throw new Error(data?.error || "Could not load the vault.");
      }
      setState({ status: data.status, items: Array.isArray(data.items) ? data.items : [] });
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the vault.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = state?.items ?? [];
  const cards = useMemo(() => items.filter((item): item is VaultCardSummary => item.kind === "card"), [items]);
  const secrets = useMemo(() => items.filter((item) => item.kind !== "card"), [items]);

  const openEditor = (kind: VaultItemKind, item: VaultItemSummary | null) => {
    setDraft(draftOf(kind, item));
    setEditing({ kind, item });
    setSaved(false);
    setDeleteArmed(false);
    setPreparingArtwork(false);
    setEditorError(null);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditing(null);
    setDraft(null);
    setDeleteArmed(false);
    setEditorError(null);
  };

  const revealSecret = async (id: string, field: VaultSecretField): Promise<string> => {
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reveal", id, field }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; value?: string; error?: string } | null;
      if (!res.ok || !data?.ok || typeof data.value !== "string") {
        throw new Error(data?.error || "Could not reveal the value.");
      }
      return data.value;
    } catch (e) {
      setEditorError(e instanceof Error ? e.message : "Could not reveal the value.");
      return "";
    }
  };

  const saveItem = async () => {
    if (!editing || !draft || saving || preparingArtwork || !draftReady(draft, editing.item)) return;
    setSaving(true);
    setEditorError(null);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", item: saveInputOf(draft, editing.item) }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Could not save.");
      setSaved(true);
      await load();
      setTimeout(() => {
        setSaved(false);
        setEditing(null);
        setDraft(null);
        setDeleteArmed(false);
      }, 550);
    } catch (e) {
      setEditorError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const deleteEditing = async () => {
    if (!editing?.item || saving || saved || preparingArtwork) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setSaving(true);
    setEditorError(null);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id: editing.item.id }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Could not delete.");
      setEditing(null);
      setDraft(null);
      setDeleteArmed(false);
      await load();
    } catch (e) {
      setEditorError(e instanceof Error ? e.message : "Could not delete.");
    } finally {
      setSaving(false);
    }
  };

  const deleteRow = async (item: VaultItemSummary) => {
    if (deletingId) return;
    setDeletingId(item.id);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id: item.id }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Could not delete.");
      await load();
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not delete.");
    } finally {
      setDeletingId(null);
    }
  };

  const set = <T extends Draft>(patch: Partial<T>) => {
    setDraft((current) => (current ? ({ ...current, ...patch } as Draft) : current));
  };

  const editingItem = editing?.item ?? null;
  const canSave = draft ? draftReady(draft, editingItem) : false;
  const originalArtworkUrl = editingItem?.kind === "card" && editingItem.hasArtwork
    ? vaultCardArtworkUrl(editingItem.id, editingItem.updatedAt)
    : null;
  const draftArtworkUrl = draft?.kind === "card" && draft.artwork !== undefined
    ? draft.artwork && `${CARD_ARTWORK_JPEG_PREFIX}${draft.artwork}`
    : originalArtworkUrl;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto scrollbar-none [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
      {loadError && !editing ? (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {loadError}
        </p>
      ) : null}

      {state === null ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : state.status === "unreadable" ? (
        <div className="rounded-xl border border-dashed border-border/50 p-4 text-center text-xs text-muted-foreground/70">
          The vault could not be opened. Its key may have changed.
        </div>
      ) : (
        <>
          {/* Cards — outer radius = tile radius (16) + container padding (20) = 36,
              and the padding is the same on the sides and top/bottom. */}
          <div className="rounded-[36px] border border-border/60 bg-muted/10 p-5">
            <div className="flex gap-4 overflow-x-auto pb-1">
              {cards.map((card) => (
                <CardTile key={card.id} card={card} onEdit={() => openEditor("card", card)} />
              ))}
              <button
                type="button"
                onClick={() => openEditor("card", null)}
                className={cn(
                  CARD_ASPECT,
                  CARD_WIDTH,
                  "flex shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border/70 text-muted-foreground transition hover:border-foreground/30 hover:text-foreground",
                )}
              >
                <span className="flex size-9 items-center justify-center rounded-full border border-dashed border-border/70">
                  <PlusIcon className="size-4" />
                </span>
                <span className="text-xs font-medium">Add card</span>
              </button>
            </div>
          </div>

          {/* Secrets — logins, API keys, contacts */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-foreground">Secrets</h3>
                <p className="text-[11px] text-muted-foreground/70">
                  {secrets.length === 1 ? "1 saved" : `${secrets.length} saved`}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                  >
                    <PlusIcon className="size-3.5" />
                    Add
                    <ChevronDown className="size-3.5 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-36 rounded-xl p-1">
                  <DropdownMenuItem onSelect={() => openEditor("login", null)}>Login</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openEditor("apiKey", null)}>API key</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openEditor("contact", null)}>Contact</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {secrets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/50 p-4 text-center text-xs text-muted-foreground/70">
                No secrets yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {secrets.map((item) => (
                  <div
                    key={item.id}
                    className="group flex items-center gap-2.5 rounded-lg border border-border bg-muted/10 px-2.5 py-1"
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground">
                      {item.kind === "login" ? (
                        <GlobeIcon className="size-3" />
                      ) : item.kind === "apiKey" ? (
                        <KeyRound className="size-3" />
                      ) : (
                        <UserRound className="size-3" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] leading-5 font-medium text-foreground">
                        {itemTitle(item)}
                      </p>
                      <p className="truncate text-[11px] leading-4 text-muted-foreground/70">
                        {itemSubtitle(item)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => openEditor(item.kind, item)}
                        className="flex size-5 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-blue-500"
                        title="Edit"
                        aria-label={`Edit ${itemTitle(item)}`}
                      >
                        <PencilIcon className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteRow(item)}
                        disabled={deletingId === item.id}
                        className="flex size-5 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-red-500 disabled:opacity-40"
                        title="Delete"
                        aria-label={`Delete ${itemTitle(item)}`}
                      >
                        {deletingId === item.id ? (
                          <Loader2Icon className="size-3 animate-spin" />
                        ) : (
                          <Trash2Icon className="size-3" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) closeEditor();
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? `${editingItem ? "Edit" : "Add"} ${KIND_LABEL[editing.kind]}` : ""}
            </DialogTitle>
            <DialogDescription>
              {editing?.kind === "card"
                ? "Saved on this computer and used to fill checkout forms."
                : editing?.kind === "login"
                  ? "Saved on this computer and used to sign in for you."
                  : editing?.kind === "apiKey"
                    ? "Saved on this computer and used when a service needs the key."
                    : "Saved on this computer and used to fill address forms."}
            </DialogDescription>
          </DialogHeader>

          {draft ? (
            <div className="py-1">
              {draft.kind === "card" ? (
                <div className="grid grid-cols-2 gap-3">
                  <VaultCardArtworkPicker
                    src={draftArtworkUrl}
                    disabled={saving || saved}
                    onChange={(artwork) => set<CardDraft>({ artwork })}
                    onBusyChange={setPreparingArtwork}
                  />
                  <Field label="Label" className="col-span-2">
                    <Input
                      value={draft.label}
                      onChange={(event) => set<CardDraft>({ label: event.target.value })}
                      placeholder="Everyday card"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Name on card" className="col-span-2">
                    <Input
                      value={draft.nameOnCard}
                      onChange={(event) => set<CardDraft>({ nameOnCard: event.target.value })}
                      placeholder="Luca Rossi"
                      autoComplete="off"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Card number" className="col-span-2">
                    <SecretInput
                      value={draft.number}
                      onChange={(number) => set<CardDraft>({ number })}
                      saved={editingItem?.kind === "card"}
                      onReveal={() =>
                        editingItem ? revealSecret(editingItem.id, "number") : Promise.resolve("")
                      }
                      placeholder="1234 5678 9012 3456"
                      inputMode="numeric"
                    />
                  </Field>
                  <Field label="Expiry">
                    <Input
                      value={draft.expiry}
                      onChange={(event) => set<CardDraft>({ expiry: event.target.value })}
                      placeholder="MM/YY"
                      inputMode="numeric"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Security code">
                    <SecretInput
                      value={draft.securityCode}
                      onChange={(securityCode) => set<CardDraft>({ securityCode })}
                      saved={editingItem?.kind === "card"}
                      onReveal={() =>
                        editingItem ? revealSecret(editingItem.id, "securityCode") : Promise.resolve("")
                      }
                      placeholder="123"
                      inputMode="numeric"
                    />
                  </Field>
                </div>
              ) : draft.kind === "login" ? (
                <div className="space-y-3">
                  <Field label="Website">
                    <Input
                      value={draft.website}
                      onChange={(event) => set<LoginDraft>({ website: event.target.value })}
                      placeholder="example.com"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Username">
                    <Input
                      value={draft.username}
                      onChange={(event) => set<LoginDraft>({ username: event.target.value })}
                      placeholder="you@example.com"
                      autoComplete="off"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Password">
                    <SecretInput
                      value={draft.password}
                      onChange={(password) => set<LoginDraft>({ password })}
                      saved={editingItem?.kind === "login"}
                      onReveal={() =>
                        editingItem ? revealSecret(editingItem.id, "password") : Promise.resolve("")
                      }
                      placeholder="Password"
                    />
                  </Field>
                  <Field label="Two-step key">
                    <SecretInput
                      value={draft.twoStepKey}
                      onChange={(twoStepKey) => set<LoginDraft>({ twoStepKey })}
                      saved={editingItem?.kind === "login" && editingItem.hasTwoStep}
                      onReveal={() =>
                        editingItem ? revealSecret(editingItem.id, "twoStepKey") : Promise.resolve("")
                      }
                      placeholder="Optional setup key"
                    />
                  </Field>
                  <Field label="Notes">
                    <Textarea
                      value={draft.notes}
                      onChange={(event) => set<LoginDraft>({ notes: event.target.value })}
                      rows={2}
                      className="resize-none rounded-xl"
                    />
                  </Field>
                </div>
              ) : draft.kind === "apiKey" ? (
                <div className="space-y-3">
                  <Field label="Name">
                    <Input
                      value={draft.name}
                      onChange={(event) => set<ApiKeyDraft>({ name: event.target.value })}
                      placeholder="OPENAI_API_KEY"
                      autoComplete="off"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Key">
                    <SecretInput
                      value={draft.key}
                      onChange={(key) => set<ApiKeyDraft>({ key })}
                      saved={editingItem?.kind === "apiKey"}
                      onReveal={() =>
                        editingItem ? revealSecret(editingItem.id, "key") : Promise.resolve("")
                      }
                      placeholder="sk-…"
                    />
                  </Field>
                  <Field label="Notes">
                    <Textarea
                      value={draft.notes}
                      onChange={(event) => set<ApiKeyDraft>({ notes: event.target.value })}
                      rows={2}
                      className="resize-none rounded-xl"
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Label" className="col-span-2">
                    <Input
                      value={draft.label}
                      onChange={(event) => set<ContactDraft>({ label: event.target.value })}
                      placeholder="Home"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Full name" className="col-span-2">
                    <Input
                      value={draft.fullName}
                      onChange={(event) => set<ContactDraft>({ fullName: event.target.value })}
                      placeholder="Luca Rossi"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Address" className="col-span-2">
                    <Input
                      value={draft.address}
                      onChange={(event) => set<ContactDraft>({ address: event.target.value })}
                      placeholder="Via Roma 1"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Address 2" className="col-span-2">
                    <Input
                      value={draft.address2}
                      onChange={(event) => set<ContactDraft>({ address2: event.target.value })}
                      placeholder="Apartment, floor, etc."
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="City">
                    <Input
                      value={draft.city}
                      onChange={(event) => set<ContactDraft>({ city: event.target.value })}
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Region">
                    <Input
                      value={draft.region}
                      onChange={(event) => set<ContactDraft>({ region: event.target.value })}
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Postal code">
                    <Input
                      value={draft.postalCode}
                      onChange={(event) => set<ContactDraft>({ postalCode: event.target.value })}
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Country">
                    <Input
                      value={draft.country}
                      onChange={(event) => set<ContactDraft>({ country: event.target.value })}
                      placeholder="IT"
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Phone">
                    <Input
                      value={draft.phone}
                      onChange={(event) => set<ContactDraft>({ phone: event.target.value })}
                      className="h-9 rounded-xl"
                    />
                  </Field>
                  <Field label="Email" className="col-span-2">
                    <Input
                      value={draft.email}
                      onChange={(event) => set<ContactDraft>({ email: event.target.value })}
                      className="h-9 rounded-xl"
                    />
                  </Field>
                </div>
              )}

              {editorError ? (
                <p className="mt-3 text-xs text-red-600 dark:text-red-400" role="alert">
                  {editorError}
                </p>
              ) : null}
            </div>
          ) : null}

          <DialogFooter className="flex-row items-center justify-between pt-2 sm:justify-between">
            {editingItem && (
              <motion.button
                layout
                type="button"
                onClick={() => void deleteEditing()}
                disabled={saving || saved || preparingArtwork}
                aria-label={deleteArmed ? "Confirm delete" : "Delete"}
                title={deleteArmed ? "Click again to delete" : "Delete"}
                transition={gentleSpring}
                className={cn(
                  "flex h-8 items-center justify-center overflow-hidden rounded-full text-red-500 transition-colors hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40",
                  deleteArmed ? "gap-1.5 px-2.5" : "w-8 px-0",
                )}
              >
                <Trash2Icon className="size-4 shrink-0" />
                <AnimatePresence initial={false}>
                  {deleteArmed ? (
                    <motion.span
                      key="delete-confirm-label"
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "auto" }}
                      exit={{ opacity: 0, width: 0 }}
                      transition={gentleSpring}
                      className="overflow-hidden whitespace-nowrap text-xs font-semibold leading-none"
                    >
                      Delete
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </motion.button>
            )}
            <ConfirmGroup
              onCancel={closeEditor}
              onConfirm={() => void saveItem()}
              saving={saving}
              saved={saved}
              confirmDisabled={!canSave || preparingArtwork}
              confirmLabel="Save"
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
