import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { GET as getArtwork } from "@/app/api/vault/card-artwork/route";
import { CARD_ARTWORK_MAX_BYTES, vaultCardArtworkUrl } from "@/lib/vault/card-artwork";
import {
  deleteVaultItem,
  listVault,
  revealVaultSecret,
  saveVaultItem,
  vaultFilePath,
  vaultKeyPath,
} from "@/lib/vault/store";
import {
  parseVaultSaveInput,
  type VaultSaveInput,
} from "@/lib/vault/types";

let root: string;
let counter = 0;

before(() => {
  root = mkdtempSync(join(tmpdir(), "qube-vault-test-"));
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

function useFreshVault(): void {
  process.env.QUBE_DATA_DIR = join(root, `case-${counter++}`);
}

function card(over: Partial<Extract<VaultSaveInput, { kind: "card" }>> = {}) {
  return {
    kind: "card" as const,
    id: null,
    label: "Everyday",
    nameOnCard: "Luca Rossi",
    expMonth: 4,
    expYear: 2031,
    billingContactId: null,
    number: "4111 1111 1111 1111",
    securityCode: "123",
    fillSites: [],
    ...over,
  };
}

describe("vault store", () => {
  it("starts empty and ready", async () => {
    useFreshVault();
    assert.deepEqual(await listVault(), { status: "ready", items: [] });
  });

  it("stores a card encrypted and lists only the last four digits", async () => {
    useFreshVault();
    const saved = await saveVaultItem(card());
    assert.equal(saved.kind, "card");
    if (saved.kind !== "card") throw new Error("wrong kind");
    assert.equal(saved.brand, "visa");
    assert.equal(saved.last4, "1111");
    assert.equal(saved.hasArtwork, false);
    assert.equal("number" in saved, false);

    const state = await listVault();
    assert.equal(state.status, "ready");
    assert.equal(state.items.length, 1);
    assert.doesNotMatch(JSON.stringify(state), /4111111111111111/u);
    assert.doesNotMatch(JSON.stringify(state), /"number"/u);

    const raw = readFileSync(vaultFilePath(), "utf8");
    assert.doesNotMatch(raw, /4111 1111 1111 1111/u);
    assert.doesNotMatch(raw, /Luca Rossi/u);
    assert.ok(existsSync(vaultKeyPath()));

    assert.equal(
      await revealVaultSecret(saved.id, "number"),
      "4111111111111111",
    );
    assert.equal(await revealVaultSecret(saved.id, "securityCode"), "123");
  });

  it("keeps the saved number and code when an edit leaves them blank", async () => {
    useFreshVault();
    const saved = await saveVaultItem(card());
    const updated = await saveVaultItem(
      card({
        id: saved.id,
        label: "Travel",
        expMonth: 8,
        expYear: 2032,
        number: null,
        securityCode: null,
        fillSites: ["shop.example"],
      }),
    );
    if (updated.kind !== "card") throw new Error("wrong kind");
    assert.equal(updated.label, "Travel");
    assert.equal(updated.expMonth, 8);
    assert.equal(updated.last4, "1111");
    assert.equal(updated.fillSites[0], "shop.example");
    assert.equal(await revealVaultSecret(saved.id, "number"), "4111111111111111");
    assert.equal(await revealVaultSecret(saved.id, "securityCode"), "123");
  });

  it("keeps artwork encrypted, serves it separately, and lets edits replace or remove it", async () => {
    useFreshVault();
    // Minimal JPEG-framed bytes to exercise storage and transport.
    const first = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
    const replacement = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xd9]);
    const artwork = first.toString("base64");
    const saved = await saveVaultItem(parseVaultSaveInput(card({ artwork })));
    if (saved.kind !== "card") throw new Error("wrong kind");

    const getSavedArtwork = () => getArtwork(new Request(
      `http://localhost${vaultCardArtworkUrl(saved.id, saved.updatedAt)}`,
    ));
    assert.equal(saved.hasArtwork, true);
    const state = await listVault();
    assert.deepEqual(state.items, [saved]);
    assert.equal("artwork" in saved, false);
    assert.ok(!readFileSync(vaultFilePath(), "utf8").includes(artwork));

    const update = { id: saved.id, number: null, securityCode: null, label: "Travel" };
    await saveVaultItem(parseVaultSaveInput(card(update)));
    const response = getSavedArtwork();
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), first);

    await saveVaultItem(parseVaultSaveInput(card({ ...update, artwork: replacement.toString("base64") })));
    assert.deepEqual(Buffer.from(await getSavedArtwork().arrayBuffer()), replacement);

    const removed = await saveVaultItem(parseVaultSaveInput(card({ ...update, artwork: null })));
    if (removed.kind !== "card") throw new Error("wrong kind");
    assert.equal(removed.hasArtwork, false);
    assert.equal(getSavedArtwork().status, 404);

    await saveVaultItem(parseVaultSaveInput(card({ ...update, artwork })));
    await deleteVaultItem(saved.id);
    assert.equal(getSavedArtwork().status, 404);
  });

  it("rejects remote URLs, SVG and oversized card artwork", () => {
    const oversized = Buffer.alloc(CARD_ARTWORK_MAX_BYTES + 1);
    oversized.set([0xff, 0xd8, 0xff]);
    oversized.set([0xff, 0xd9], oversized.length - 2);
    for (const artwork of [
      "https://example.com/card.jpg",
      Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString("base64"),
      oversized.toString("base64"),
    ]) {
      assert.throws(() => parseVaultSaveInput(card({ artwork })), /artwork must be a JPEG/u);
    }
  });

  it("creates, edits, reveals, and deletes a login", async () => {
    useFreshVault();
    const input = {
      kind: "login" as const,
      id: null,
      website: "https://example.com",
      username: "luca",
      notes: "work",
      password: "hunter2",
    };
    const saved = await saveVaultItem(input);
    if (saved.kind !== "login") throw new Error("wrong kind");
    assert.equal(saved.hasPassword, true);
    assert.equal("password" in saved, false);

    const edited = await saveVaultItem({ ...input, id: saved.id, password: null });
    if (edited.kind !== "login") throw new Error("wrong kind");
    assert.equal(edited.username, "luca");
    assert.equal(await revealVaultSecret(saved.id, "password"), "hunter2");

    await deleteVaultItem(saved.id);
    assert.equal((await listVault()).items.length, 0);
  });

  it("stores contacts without a secret", async () => {
    useFreshVault();
    const saved = await saveVaultItem({
      kind: "contact",
      id: null,
      label: "Home",
      fullName: "Luca Rossi",
      address: "Via Roma 1",
      address2: "",
      city: "Milan",
      region: "MI",
      postalCode: "20100",
      country: "it",
      phone: "+3902000000",
      email: "luca@example.com",
    });
    if (saved.kind !== "contact") throw new Error("wrong kind");
    assert.equal(saved.country, "IT");
    assert.equal(saved.fullName, "Luca Rossi");
  });

  it("requires an API key on create but keeps it on edit", async () => {
    useFreshVault();
    const base = {
      kind: "apiKey" as const,
      id: null,
      name: "OPENAI_API_KEY",
      notes: "",
    };
    const saved = await saveVaultItem({ ...base, key: "sk-test-123" });
    if (saved.kind !== "apiKey") throw new Error("wrong kind");
    assert.equal(saved.hasKey, true);
    assert.equal("key" in saved, false);

    const edited = await saveVaultItem({ ...base, id: saved.id, key: null });
    assert.equal(edited.kind, "apiKey");
    assert.equal(await revealVaultSecret(saved.id, "key"), "sk-test-123");
  });

  it("rejects invalid card data at the boundary", () => {
    assert.throws(
      () => parseVaultSaveInput(card({ expMonth: 13 })),
      /expiry month/iu,
    );
    assert.throws(
      () => parseVaultSaveInput(card({ number: "1234" })),
      /12 to 19 digits/u,
    );
    assert.throws(
      () => parseVaultSaveInput(card({ securityCode: "12" })),
      /security code/u,
    );
  });

  it("reports a replaced key as unreadable and refuses to overwrite", async () => {
    useFreshVault();
    const saved = await saveVaultItem(card());
    writeFileSync(vaultKeyPath(), "00".repeat(32), { mode: 0o600 });

    const state = await listVault();
    assert.equal(state.status, "unreadable");
    assert.equal(state.items.length, 0);
    await assert.rejects(
      saveVaultItem(card({ id: saved.id, label: "Changed" })),
      /unreadable/iu,
    );
    // The original ciphertext is untouched.
    assert.ok(readFileSync(vaultFilePath(), "utf8").length > 0);
  });
});
