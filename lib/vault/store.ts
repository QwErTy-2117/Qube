import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { getDataDir } from "@/lib/data-dir";
import {
  VaultItemNotFoundError,
  VaultUnreadableError,
  VaultValidationError,
  assertValidApiKeyName,
  vaultCardBrand,
  vaultCardDigits,
  type VaultApiKeySummary,
  type VaultCardSummary,
  type VaultContactFields,
  type VaultContactSummary,
  type VaultItemKind,
  type VaultItemSummary,
  type VaultLoginSummary,
  type VaultSaveInput,
  type VaultSecretField,
  type VaultState,
  VAULT_ITEMS_LIMIT,
} from "./types";

/**
 * Local vault persistence.
 *
 * The vault JSON is AES-256-GCM encrypted with a per-install key stored beside
 * it (mode 0600). That is not hardware-backed, but it keeps card numbers and
 * passwords out of plaintext files, backups, and logs. A missing or replaced
 * key marks the vault unreadable instead of silently overwriting the data.
 */

const VAULT_VERSION = 1;
const AAD = Buffer.from("qube-vault-v1", "utf8");

interface StoredLogin {
  id: string;
  kind: "login";
  createdAt: number;
  updatedAt: number;
  website: string;
  username: string;
  notes: string;
  password: string | null;
  twoStepKey: string | null;
}

interface StoredCard {
  id: string;
  kind: "card";
  createdAt: number;
  updatedAt: number;
  label: string;
  nameOnCard: string;
  brand: ReturnType<typeof vaultCardBrand>;
  last4: string;
  expMonth: number;
  expYear: number;
  billingContactId: string | null;
  fillSites: string[];
  number: string | null;
  securityCode: string | null;
  artwork?: string | null;
}

interface StoredContact extends VaultContactFields {
  id: string;
  kind: "contact";
  createdAt: number;
  updatedAt: number;
}

interface StoredApiKey {
  id: string;
  kind: "apiKey";
  createdAt: number;
  updatedAt: number;
  name: string;
  notes: string;
  key: string | null;
}

type StoredVaultItem = StoredLogin | StoredCard | StoredContact | StoredApiKey;

interface VaultPayload {
  items: StoredVaultItem[];
}

interface VaultEnvelope {
  version: number;
  iv: string;
  tag: string;
  data: string;
}

function memoryDir(): string {
  return join(getDataDir(), ".memory");
}

function vaultFile(): string {
  return join(memoryDir(), "vault.json");
}

function keyFile(): string {
  return join(memoryDir(), "vault.key");
}

function ensureDirs(): void {
  const dir = memoryDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function atomicWrite(path: string, contents: string, mode = 0o600): void {
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, contents, { encoding: "utf8", mode });
    renameSync(tmp, path);
  } catch (error) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // Best-effort cleanup only.
    }
    throw error;
  }
}

function readKey(): Buffer | null {
  if (!existsSync(keyFile())) return null;
  const raw = readFileSync(keyFile(), "utf8").trim();
  if (!/^[0-9a-f]{64}$/iu.test(raw)) {
    throw new VaultUnreadableError("The vault key is damaged.");
  }
  return Buffer.from(raw, "hex");
}

function getOrCreateKey(): Buffer {
  const existing = readKey();
  if (existing) return existing;
  ensureDirs();
  const key = randomBytes(32);
  atomicWrite(keyFile(), key.toString("hex"), 0o600);
  try {
    chmodSync(keyFile(), 0o600);
  } catch {
    // Windows has no POSIX mode; the write mode above is the fallback.
  }
  return key;
}

function seal(payload: VaultPayload): string {
  const key = getOrCreateKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(AAD);
  const data = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(payload), "utf8")),
    cipher.final(),
  ]);
  const envelope: VaultEnvelope = {
    version: VAULT_VERSION,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
  return JSON.stringify(envelope);
}

function unseal(raw: string): VaultPayload {
  let envelope: VaultEnvelope;
  try {
    envelope = JSON.parse(raw) as VaultEnvelope;
  } catch {
    throw new VaultUnreadableError("The vault file is damaged.");
  }
  if (
    !envelope ||
    envelope.version !== VAULT_VERSION ||
    typeof envelope.iv !== "string" ||
    typeof envelope.tag !== "string" ||
    typeof envelope.data !== "string"
  ) {
    throw new VaultUnreadableError("The vault file has an unsupported format.");
  }
  const key = readKey();
  if (!key) throw new VaultUnreadableError("The vault key is missing.");
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(envelope.iv, "base64"),
    );
    decipher.setAAD(AAD);
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, "base64")),
      decipher.final(),
    ]);
    const parsed = JSON.parse(plain.toString("utf8")) as VaultPayload;
    if (!parsed || !Array.isArray(parsed.items)) {
      throw new Error("invalid payload");
    }
    return { items: parsed.items };
  } catch {
    throw new VaultUnreadableError(
      "The vault could not be decrypted. Its key may have changed.",
    );
  }
}

/** Serialize writes so concurrent API calls cannot lose items. */
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => T): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function loadPayload(): VaultPayload {
  if (!existsSync(vaultFile())) return { items: [] };
  return unseal(readFileSync(vaultFile(), "utf8"));
}

function persist(payload: VaultPayload): void {
  ensureDirs();
  atomicWrite(vaultFile(), seal(payload));
}

function summary(item: StoredVaultItem): VaultItemSummary {
  switch (item.kind) {
    case "login":
      return {
        id: item.id,
        kind: "login",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        website: item.website,
        username: item.username,
        notes: item.notes,
        hasPassword: item.password !== null && item.password !== "",
        hasTwoStep: item.twoStepKey !== null && item.twoStepKey !== "",
      } satisfies VaultLoginSummary;
    case "card":
      return {
        id: item.id,
        kind: "card",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        label: item.label,
        nameOnCard: item.nameOnCard,
        brand: item.brand,
        last4: item.last4,
        expMonth: item.expMonth,
        expYear: item.expYear,
        billingContactId: item.billingContactId,
        fillSites: [...item.fillSites],
        hasArtwork: Boolean(item.artwork),
      } satisfies VaultCardSummary;
    case "contact":
      return {
        id: item.id,
        kind: "contact",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        label: item.label,
        fullName: item.fullName,
        address: item.address,
        address2: item.address2,
        city: item.city,
        region: item.region,
        postalCode: item.postalCode,
        country: item.country,
        phone: item.phone,
        email: item.email,
      } satisfies VaultContactSummary;
    case "apiKey":
      return {
        id: item.id,
        kind: "apiKey",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        name: item.name,
        notes: item.notes,
        hasKey: item.key !== null && item.key !== "",
      } satisfies VaultApiKeySummary;
  }
}

function findByKind<K extends VaultItemKind>(
  items: StoredVaultItem[],
  id: string,
  kind: K,
): Extract<StoredVaultItem, { kind: K }> {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new VaultItemNotFoundError(id);
  if (item.kind !== kind) {
    throw new VaultValidationError(`Vault item ${id} is not a ${kind}.`);
  }
  return item as Extract<StoredVaultItem, { kind: K }>;
}

function newId(): string {
  return `vault_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function assertCapacity(payload: VaultPayload): void {
  if (payload.items.length >= VAULT_ITEMS_LIMIT) {
    throw new VaultValidationError(
      `The vault is full (max ${VAULT_ITEMS_LIMIT} items).`,
    );
  }
}

/** Public list. Never includes passwords, card numbers, CVCs, or API keys. */
export async function listVault(): Promise<VaultState> {
  if (!existsSync(vaultFile())) return { status: "ready", items: [] };
  try {
    const payload = loadPayload();
    return { status: "ready", items: payload.items.map(summary) };
  } catch (error) {
    if (error instanceof VaultUnreadableError) {
      return { status: "unreadable", items: [] };
    }
    throw error;
  }
}

/** Create or update one item. Returns its redacted summary. */
export async function saveVaultItem(input: VaultSaveInput): Promise<VaultItemSummary> {
  return serialized(() => {
    let payload: VaultPayload;
    try {
      payload = loadPayload();
    } catch (error) {
      if (error instanceof VaultUnreadableError) {
        throw new VaultUnreadableError(
          "The vault is unreadable; refusing to overwrite it.",
        );
      }
      throw error;
    }
    const now = Date.now();

    switch (input.kind) {
      case "login": {
        if (input.id === null) {
          assertCapacity(payload);
          if (!input.website) throw new VaultValidationError("A website is required.");
          if (!input.password) throw new VaultValidationError("A password is required.");
          const item: StoredLogin = {
            id: newId(),
            kind: "login",
            createdAt: now,
            updatedAt: now,
            website: input.website,
            username: input.username,
            notes: input.notes,
            password: input.password,
            twoStepKey:
              input.twoStepKey === undefined || input.twoStepKey === ""
                ? null
                : input.twoStepKey,
          };
          payload.items.push(item);
          persist(payload);
          return summary(item);
        }
        const item = findByKind(payload.items, input.id, "login");
        if (!input.website) throw new VaultValidationError("A website is required.");
        item.website = input.website;
        item.username = input.username;
        item.notes = input.notes;
        if (input.password !== null) item.password = input.password;
        if (input.twoStepKey !== undefined) {
          item.twoStepKey = input.twoStepKey === "" ? null : input.twoStepKey;
        }
        item.updatedAt = now;
        persist(payload);
        return summary(item);
      }
      case "card": {
        const digits =
          input.number === null ? null : vaultCardDigits(input.number);
        if (input.id === null) {
          assertCapacity(payload);
          if (!digits) throw new VaultValidationError("A card number is required.");
          const item: StoredCard = {
            id: newId(),
            kind: "card",
            createdAt: now,
            updatedAt: now,
            label: input.label,
            nameOnCard: input.nameOnCard,
            brand: vaultCardBrand(digits),
            last4: vaultCardDigits(digits).slice(-4),
            expMonth: input.expMonth,
            expYear: input.expYear,
            billingContactId: input.billingContactId,
            fillSites: input.fillSites ?? [],
            number: digits,
            securityCode: input.securityCode,
            artwork: input.artwork ?? null,
          };
          payload.items.push(item);
          persist(payload);
          return summary(item);
        }
        const item = findByKind(payload.items, input.id, "card");
        item.label = input.label;
        item.nameOnCard = input.nameOnCard;
        item.expMonth = input.expMonth;
        item.expYear = input.expYear;
        item.billingContactId = input.billingContactId;
        if (input.fillSites !== undefined) item.fillSites = input.fillSites;
        if (digits !== null) {
          item.number = digits;
          item.brand = vaultCardBrand(digits);
          item.last4 = vaultCardDigits(digits).slice(-4);
        }
        if (input.securityCode !== null) item.securityCode = input.securityCode;
        if (input.artwork !== undefined) item.artwork = input.artwork;
        item.updatedAt = now;
        persist(payload);
        return summary(item);
      }
      case "contact": {
        if (input.id === null) {
          assertCapacity(payload);
          const item: StoredContact = {
            id: newId(),
            kind: "contact",
            createdAt: now,
            updatedAt: now,
            label: input.label,
            fullName: input.fullName,
            address: input.address,
            address2: input.address2,
            city: input.city,
            region: input.region,
            postalCode: input.postalCode,
            country: input.country.trim().toUpperCase(),
            phone: input.phone,
            email: input.email,
          };
          payload.items.push(item);
          persist(payload);
          return summary(item);
        }
        const item = findByKind(payload.items, input.id, "contact");
        item.label = input.label;
        item.fullName = input.fullName;
        item.address = input.address;
        item.address2 = input.address2;
        item.city = input.city;
        item.region = input.region;
        item.postalCode = input.postalCode;
        item.country = input.country.trim().toUpperCase();
        item.phone = input.phone;
        item.email = input.email;
        item.updatedAt = now;
        persist(payload);
        return summary(item);
      }
      case "apiKey": {
        assertValidApiKeyName(input.name);
        if (input.id === null) {
          assertCapacity(payload);
          if (!input.key) throw new VaultValidationError("An API key is required.");
          const item: StoredApiKey = {
            id: newId(),
            kind: "apiKey",
            createdAt: now,
            updatedAt: now,
            name: input.name,
            notes: input.notes,
            key: input.key,
          };
          payload.items.push(item);
          persist(payload);
          return summary(item);
        }
        const item = findByKind(payload.items, input.id, "apiKey");
        item.name = input.name;
        item.notes = input.notes;
        if (input.key !== null) item.key = input.key;
        item.updatedAt = now;
        persist(payload);
        return summary(item);
      }
    }
  });
}

export async function deleteVaultItem(id: string): Promise<void> {
  await serialized(() => {
    const payload = loadPayload();
    const index = payload.items.findIndex((item) => item.id === id);
    if (index === -1) throw new VaultItemNotFoundError(id);
    payload.items.splice(index, 1);
    persist(payload);
  });
}

/** Read artwork separately so the vault list contains only a presence marker. */
export function getVaultCardArtwork(id: string): Buffer | null {
  const card = loadPayload().items.find((item) => item.id === id);
  return card?.kind === "card" && card.artwork ? Buffer.from(card.artwork, "base64") : null;
}

/** Return one saved secret for an editor or a copy action. */
export async function revealVaultSecret(
  id: string,
  field: VaultSecretField,
): Promise<string> {
  const payload = loadPayload();
  const item = payload.items.find((candidate) => candidate.id === id);
  if (!item) throw new VaultItemNotFoundError(id);

  let value: string | null = null;
  if (item.kind === "login" && (field === "password" || field === "twoStepKey")) {
    value = item[field];
  } else if (
    item.kind === "card" &&
    (field === "number" || field === "securityCode")
  ) {
    value = item[field];
  } else if (item.kind === "apiKey" && field === "key") {
    value = item.key;
  } else {
    throw new VaultValidationError(`This item has no ${field} secret.`);
  }
  if (value === null) throw new VaultItemNotFoundError(`${id}:${field}`);
  return value;
}

/** Diagnostic helper for tests and backups; returns the raw encrypted file. */
export function vaultFilePath(): string {
  return vaultFile();
}

export function vaultKeyPath(): string {
  return keyFile();
}
