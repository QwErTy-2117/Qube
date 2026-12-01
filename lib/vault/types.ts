/**
 * Vault item shapes and validation shared by the vault store and its API.
 *
 * The list API never returns secret values. Cards expose only brand and last
 * four digits; logins and API keys expose boolean "has secret" markers. Use
 * `revealVaultSecret` when an editor needs the stored value.
 */

import { CARD_ARTWORK_MAX_BYTES } from "./card-artwork";

export type VaultItemKind = "login" | "card" | "contact" | "apiKey";

export type VaultCardBrand = "visa" | "mastercard" | "amex" | "discover";

export type VaultSecretField =
  | "password"
  | "twoStepKey"
  | "number"
  | "securityCode"
  | "key";

export interface VaultItemBase {
  id: string;
  kind: VaultItemKind;
  createdAt: number;
  updatedAt: number;
}

export interface VaultLoginSummary extends VaultItemBase {
  kind: "login";
  website: string;
  username: string;
  notes: string;
  hasPassword: boolean;
  hasTwoStep: boolean;
}

export interface VaultCardSummary extends VaultItemBase {
  kind: "card";
  label: string;
  nameOnCard: string;
  brand: VaultCardBrand | null;
  last4: string;
  expMonth: number;
  expYear: number;
  billingContactId: string | null;
  fillSites: string[];
  hasArtwork: boolean;
}

export interface VaultContactFields {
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
}

export interface VaultContactSummary extends VaultItemBase, VaultContactFields {
  kind: "contact";
}

export interface VaultApiKeySummary extends VaultItemBase {
  kind: "apiKey";
  name: string;
  notes: string;
  hasKey: boolean;
}

export type VaultItemSummary =
  | VaultLoginSummary
  | VaultCardSummary
  | VaultContactSummary
  | VaultApiKeySummary;

export type VaultStatus = "ready" | "unreadable";

export interface VaultState {
  status: VaultStatus;
  items: VaultItemSummary[];
}

export type VaultSaveInput =
  | {
      kind: "login";
      id: string | null;
      website: string;
      username: string;
      notes: string;
      /** null keeps the saved password when editing. */
      password: string | null;
      /** undefined keeps the saved key; "" removes it. */
      twoStepKey?: string;
    }
  | {
      kind: "card";
      id: string | null;
      label: string;
      nameOnCard: string;
      expMonth: number;
      expYear: number;
      billingContactId: string | null;
      /** null keeps the saved number when editing. */
      number: string | null;
      /** null keeps the saved code when editing. */
      securityCode: string | null;
      fillSites?: string[];
      /** Base64 JPEG. Omit to keep the saved artwork; null removes it. */
      artwork?: string | null;
    }
  | ({ kind: "contact"; id: string | null } & VaultContactFields)
  | {
      kind: "apiKey";
      id: string | null;
      name: string;
      notes: string;
      /** null keeps the saved key when editing. */
      key: string | null;
    };

export interface VaultRevealInput {
  id: string;
  field: VaultSecretField;
}

export const VAULT_TEXT_LIMIT = 512;
export const VAULT_FILL_SITE_LIMIT = 100;
export const VAULT_NOTES_LIMIT = 4096;
export const VAULT_PASSWORD_LIMIT = 1024;
export const VAULT_API_KEY_LIMIT = 8192;
export const VAULT_ITEMS_LIMIT = 5000;
export const API_KEY_NAME_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/u;

export class VaultValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VaultValidationError";
  }
}

export class VaultItemNotFoundError extends Error {
  constructor(id: string) {
    super(`Vault item not found: ${id}`);
    this.name = "VaultItemNotFoundError";
  }
}

export class VaultUnreadableError extends Error {
  constructor(message = "The vault could not be opened.") {
    super(message);
    this.name = "VaultUnreadableError";
  }
}

export function vaultExpiryText(month: number, year: number): string {
  return `${String(month).padStart(2, "0")}/${String(year % 100).padStart(2, "0")}`;
}

export function parseVaultExpiry(text: string): { month: number; year: number } | null {
  const plain = text.normalize("NFKC").trim();
  const match =
    /^(\d{1,2})\s*[-./\s]\s*(\d{2}|\d{4})$/u.exec(plain) ??
    /^(\d{2})(\d{2}|\d{4})$/u.exec(plain);
  if (!match?.[1] || !match[2]) return null;
  const month = Number(match[1]);
  const year = match[2].length === 2 ? 2000 + Number(match[2]) : Number(match[2]);
  return month >= 1 && month <= 12 ? { month, year } : null;
}

export function vaultCardDigits(number: string): string {
  return number.replace(/\D/gu, "");
}

export function vaultCardBrand(number: string): VaultCardBrand | null {
  const digits = vaultCardDigits(number);
  if (/^4/u.test(digits)) return "visa";
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/u.test(digits)) return "mastercard";
  if (/^3[47]/u.test(digits)) return "amex";
  if (/^(6011|65|64[4-9])/u.test(digits)) return "discover";
  return null;
}

function text(value: unknown, field: string, limit = VAULT_TEXT_LIMIT, required = false): string {
  if (typeof value !== "string") {
    if (!required && (value === undefined || value === null)) return "";
    throw new VaultValidationError(`${field} must be a string.`);
  }
  if (value.length > limit) {
    throw new VaultValidationError(`${field} is too long (max ${limit} characters).`);
  }
  return value;
}

function secret(value: unknown, field: string, limit: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new VaultValidationError(`${field} must be a string.`);
  const trimmed = value.trim();
  if (trimmed.length > limit) {
    throw new VaultValidationError(`${field} is too long (max ${limit} characters).`);
  }
  return trimmed === "" ? null : trimmed;
}

function month(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 12) {
    throw new VaultValidationError("Card expiry month must be between 1 and 12.");
  }
  return value as number;
}

function year(value: unknown): number {
  if (!Number.isInteger(value)) throw new VaultValidationError("Card expiry year is invalid.");
  const n = value as number;
  if (n >= 100) {
    if (n < 2000 || n > 2100) throw new VaultValidationError("Card expiry year is invalid.");
    return n;
  }
  if (n < 0 || n > 99) throw new VaultValidationError("Card expiry year is invalid.");
  return 2000 + n;
}

function booleanOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new VaultValidationError("billingContactId must be a string or null.");
  return value.trim() === "" ? null : value.trim();
}

function cardArtwork(value: unknown): string | null {
  if (value === null) return null;
  // Check the decoded size before writing anything to the encrypted vault.
  if (typeof value !== "string" || value.length > 4 * Math.ceil(CARD_ARTWORK_MAX_BYTES / 3)) {
    throw new VaultValidationError("Card artwork must be a JPEG under 256 KB.");
  }
  const bytes = Buffer.from(value, "base64");
  if (
    bytes.length < 5 ||
    bytes.length > CARD_ARTWORK_MAX_BYTES ||
    bytes.toString("base64") !== value ||
    bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff ||
    bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9
  ) {
    throw new VaultValidationError("Card artwork must be a JPEG under 256 KB.");
  }
  return value;
}

/** Validate and normalize an incoming save payload at the API boundary. */
export function parseVaultSaveInput(value: unknown): VaultSaveInput {
  if (!value || typeof value !== "object") throw new VaultValidationError("item must be an object.");
  const input = value as Record<string, unknown>;
  const id = input.id === null || input.id === undefined ? null : text(input.id, "id", 128, true);

  switch (input.kind) {
    case "login":
      return {
        kind: "login",
        id,
        website: text(input.website, "website", VAULT_TEXT_LIMIT, true).trim(),
        username: text(input.username, "username").trim(),
        notes: text(input.notes, "notes", VAULT_NOTES_LIMIT),
        password: secret(input.password, "password", VAULT_PASSWORD_LIMIT),
        ...(input.twoStepKey === undefined
          ? {}
          : { twoStepKey: secret(input.twoStepKey, "twoStepKey", VAULT_TEXT_LIMIT) ?? "" }),
      };
    case "card": {
      if (typeof input.expMonth !== "number" || typeof input.expYear !== "number") {
        throw new VaultValidationError("Card expiry is required.");
      }
      const number = secret(input.number, "number", 32);
      const digits = number === null ? null : vaultCardDigits(number);
      if (digits !== null && (digits.length < 12 || digits.length > 19)) {
        throw new VaultValidationError("Card number must have 12 to 19 digits.");
      }
      const code = secret(input.securityCode, "securityCode", 8);
      if (code !== null && !/^\d{3,4}$/u.test(code)) {
        throw new VaultValidationError("Card security code must have 3 or 4 digits.");
      }
      const fillSites = Array.isArray(input.fillSites)
        ? input.fillSites.map((site) => text(site, "fill site", VAULT_TEXT_LIMIT).trim()).filter(Boolean)
        : [];
      if (fillSites.length > VAULT_FILL_SITE_LIMIT) {
        throw new VaultValidationError(`Too many fill sites (max ${VAULT_FILL_SITE_LIMIT}).`);
      }
      return {
        kind: "card",
        id,
        label: text(input.label, "label").trim(),
        nameOnCard: text(input.nameOnCard, "name on card").trim(),
        expMonth: month(input.expMonth),
        expYear: year(input.expYear),
        billingContactId: booleanOrNull(input.billingContactId),
        number: digits,
        securityCode: code,
        fillSites: [...new Set(fillSites)],
        ...(input.artwork === undefined ? {} : { artwork: cardArtwork(input.artwork) }),
      };
    }
    case "contact": {
      const contact: VaultContactFields = {
        label: text(input.label, "label").trim(),
        fullName: text(input.fullName, "full name").trim(),
        address: text(input.address, "address").trim(),
        address2: text(input.address2, "address 2").trim(),
        city: text(input.city, "city").trim(),
        region: text(input.region, "region").trim(),
        postalCode: text(input.postalCode, "postal code").trim(),
        country: text(input.country, "country").trim().toUpperCase(),
        phone: text(input.phone, "phone").trim(),
        email: text(input.email, "email").trim(),
      };
      if (
        ![contact.fullName, contact.address, contact.phone, contact.email].some(
          (field) => field.trim() !== "",
        )
      ) {
        throw new VaultValidationError("Add a name, address, phone, or email.");
      }
      return { kind: "contact", id, ...contact };
    }
    case "apiKey":
      return {
        kind: "apiKey",
        id,
        name: text(input.name, "name", 64, true).trim(),
        notes: text(input.notes, "notes", VAULT_NOTES_LIMIT),
        key: secret(input.key, "key", VAULT_API_KEY_LIMIT),
      };
    default:
      throw new VaultValidationError("Unknown vault item kind.");
  }
}

export function assertValidApiKeyName(name: string): void {
  if (!API_KEY_NAME_PATTERN.test(name)) {
    throw new VaultValidationError(
      "API key names use uppercase letters, digits, and underscores, starting with a letter.",
    );
  }
}
