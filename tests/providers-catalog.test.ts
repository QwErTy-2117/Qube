/**
 * The provider catalog is a claim about the market and about what Qube can
 * actually call. These tests pin both: fifteen entries in popularity order, and
 * a transport that exists in the client.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  POPULAR_PROVIDERS,
  SUBSCRIPTIONS,
  providerById,
  transportNote,
  transportSupported,
} from "@/lib/providers/catalog";
import { LOBE_ICONS_MAP } from "@/lib/provider-icons";
import {
  customProviderId,
  isConnected,
  newProviderDraft,
  upsertProvider,
  type ProviderConfig,
} from "@/lib/providers/connections";

describe("provider catalog", () => {
  it("lists exactly fifteen providers in popularity order", () => {
    assert.equal(POPULAR_PROVIDERS.length, 15);
    assert.deepEqual(
      POPULAR_PROVIDERS.map((entry) => entry.rank),
      Array.from({ length: 15 }, (_, index) => index + 1),
    );
  });

  it("has unique ids and a brand mark for every entry", () => {
    const ids = POPULAR_PROVIDERS.map((entry) => entry.id);
    assert.equal(new Set(ids).size, ids.length, "ids are unique");
    for (const entry of POPULAR_PROVIDERS) {
      assert.ok(entry.name.trim().length > 0, `${entry.id} has a name`);
      assert.ok(entry.description.trim().length > 0, `${entry.id} has a description`);
      assert.ok(LOBE_ICONS_MAP[entry.icon], `${entry.id} has a real brand mark (${entry.icon})`);
    }
  });

  it("leads with the three labs that dominate spend", () => {
    assert.deepEqual(
      POPULAR_PROVIDERS.slice(0, 3).map((entry) => entry.id),
      ["openai", "anthropic", "google"],
    );
  });

  it("every transport has a client, and only Azure carries a setup note", () => {
    for (const entry of POPULAR_PROVIDERS) {
      assert.equal(transportSupported(entry), true, `${entry.id} must be connectable`);
      const note = transportNote(entry);
      if (entry.transport === "azure") {
        assert.match(String(note), /resource endpoint/);
      } else {
        assert.equal(note, null, `${entry.id} needs no special note`);
      }
    }
  });

  it("names Anthropic and Azure as first-class transports", () => {
    const byTransport = (transport: string) => POPULAR_PROVIDERS.filter((entry) => entry.transport === transport).map((entry) => entry.id);
    assert.deepEqual(byTransport("anthropic"), ["anthropic"]);
    assert.deepEqual(byTransport("azure"), ["azure"]);
    assert.deepEqual(byTransport("mistral"), ["mistral"]);
    assert.ok(byTransport("openai").length >= 9);
  });

  it("every API provider carries a base URL and a place to get a key", () => {
    for (const entry of POPULAR_PROVIDERS) {
      if (entry.kind === "api" && entry.transport !== "azure") {
        assert.ok(entry.baseURL, `${entry.id} has a base URL`);
        assert.ok(entry.keyUrl, `${entry.id} says where to get a key`);
      }
    }
  });

  it("offers the two subscription accounts as circles", () => {
    assert.deepEqual(
      SUBSCRIPTIONS.map((entry) => entry.id),
      ["chatgpt", "claude"],
    );
    for (const entry of SUBSCRIPTIONS) assert.ok(LOBE_ICONS_MAP[entry.icon]);
  });

  it("finds a provider by id and nothing for a stranger", () => {
    assert.equal(providerById("deepseek")?.name, "DeepSeek");
    assert.equal(providerById("nope"), undefined);
  });
});

describe("connections", () => {
  const base: ProviderConfig = {
    id: "openai",
    name: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    enabled: true,
    hasApiKey: true,
    apiKey: "sk-test",
    models: [{ id: "openai:gpt", name: "GPT", enabled: true }],
  };

  it("needs a key, a model and enabled to count as connected", () => {
    assert.equal(isConnected(base), true);
    assert.equal(isConnected({ ...base, enabled: false }), false);
    assert.equal(isConnected({ ...base, apiKey: undefined }), false);
    assert.equal(isConnected({ ...base, models: [{ id: "x", name: "x", enabled: false }] }), false);
  });

  it("lets a local endpoint connect without a key", () => {
    assert.equal(
      isConnected({ ...base, apiKey: undefined, baseURL: "http://localhost:11434/v1" }),
      true,
    );
  });

  it("upserts without disturbing the other providers", () => {
    const other: ProviderConfig = { ...base, id: "groq", name: "Groq" };
    const list = [other];
    const added = upsertProvider(list, base);
    assert.equal(added.length, 2);
    assert.equal(list.length, 1, "the input list is not mutated");
    const replaced = upsertProvider(added, { ...base, apiKey: "sk-new" });
    assert.equal(replaced.length, 2);
    assert.equal(replaced.find((entry) => entry.id === "openai")?.apiKey, "sk-new");
  });

  it("builds a stable id and a draft with no models yet", () => {
    assert.equal(customProviderId("My Gateway!"), "custom-my-gateway");
    assert.equal(customProviderId("!!!"), "custom-provider");
    const draft = newProviderDraft({ id: "custom-x", name: "X", baseURL: "https://x.test/v1/", apiKey: " k " });
    assert.equal(draft.baseURL, "https://x.test/v1");
    assert.equal(draft.apiKey, "k");
    assert.equal(draft.enabled, false);
    assert.deepEqual(draft.models, []);
  });
});
