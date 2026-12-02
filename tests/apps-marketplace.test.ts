/**
 * The marketplace's rules: which apps Qube owns, which Composio copies it
 * hides, how the long tail is categorised, and whether the GitHub App is
 * configured on this install.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  APP_CATEGORIES,
  LOCAL_APPS,
  categoryFor,
  isComposioAppHidden,
  isLocalApp,
  localApp,
} from "@/lib/apps/catalog";
import { githubConfig } from "@/lib/apps/github";

describe("apps marketplace catalog", () => {
  it("owns exactly the three apps that are not Composio toolkits", () => {
    assert.deepEqual(
      LOCAL_APPS.map((app) => app.id),
      ["github", "telegram", "whatsapp"],
    );
    for (const app of LOCAL_APPS) {
      assert.ok(app.name && app.description, `${app.id} is described`);
      assert.ok(app.abilities.length > 0, `${app.id} says what Qube can do`);
    }
  });

  it("recognises its own ids and nobody else's", () => {
    assert.equal(isLocalApp("github"), true);
    assert.equal(isLocalApp("gmail"), false);
    assert.equal(localApp("telegram")?.name, "Telegram");
    assert.equal(localApp("nope"), undefined);
  });

  it("hides the Composio copies that would create a second GitHub, Telegram or WhatsApp", () => {
    for (const id of ["github", "telegram", "whatsapp", "GitHub"]) {
      assert.equal(isComposioAppHidden(id), true, `${id} must not be offered twice`);
    }
    for (const id of ["gmail", "slack", "notion", "linear"]) {
      assert.equal(isComposioAppHidden(id), false);
    }
  });

  it("categorises the apps people actually connect", () => {
    assert.equal(categoryFor("gmail"), "Communication");
    assert.equal(categoryFor("slack"), "Communication");
    assert.equal(categoryFor("linear"), "Developer");
    assert.equal(categoryFor("github"), "Developer");
    assert.equal(categoryFor("google-drive"), "Files");
    assert.equal(categoryFor("stripe"), "Money");
    assert.equal(categoryFor("openai"), "AI");
    assert.equal(categoryFor("notion"), "Productivity");
  });

  it("falls back by name instead of an unbrowsable bucket", () => {
    assert.equal(categoryFor("acme-mailer", "Acme Mailer"), "Communication");
    assert.equal(categoryFor("acme-deploys", "Deploy Bot"), "Developer");
    assert.equal(categoryFor("unknown-thing"), "Productivity");
  });

  it("lists the categories the page offers, including Local", () => {
    assert.ok(APP_CATEGORIES.includes("Local"));
    assert.ok(APP_CATEGORIES.includes("Communication"));
  });
});

describe("GitHub App configuration", () => {
  it("is unavailable until the install provides its own client id", () => {
    assert.equal(githubConfig({} as NodeJS.ProcessEnv), null);
    assert.equal(githubConfig({ QUBE_GITHUB_CLIENT_ID: "  " } as unknown as NodeJS.ProcessEnv), null);
  });

  it("accepts a client id and the optional slug", () => {
    const config = githubConfig({
      QUBE_GITHUB_CLIENT_ID: "Iv1.abc123",
      QUBE_GITHUB_APP_SLUG: "qube-app",
    } as unknown as NodeJS.ProcessEnv);
    assert.deepEqual(config, { clientId: "Iv1.abc123", clientSecret: undefined, slug: "qube-app" });
  });

  it("rejects a client id that could break the request", () => {
    for (const bad of ["abc def", "abc/def", "abc?x=1", "abc&y"]) {
      assert.equal(githubConfig({ QUBE_GITHUB_CLIENT_ID: bad } as unknown as NodeJS.ProcessEnv), null, bad);
    }
  });
});

describe("WhatsApp transport", () => {
  it("degrades honestly without a bridge", async () => {
    const { whatsappStatus, whatsappBridgeUrl } = await import("@/lib/apps/whatsapp");
    const previous = process.env.QUBE_WHATSAPP_BRIDGE_URL;
    delete process.env.QUBE_WHATSAPP_BRIDGE_URL;
    try {
      assert.equal(whatsappBridgeUrl(), null);
      const status = await whatsappStatus();
      assert.equal(status.connected, false);
      assert.match(String(status.reason), /bridge/i);
    } finally {
      if (previous !== undefined) process.env.QUBE_WHATSAPP_BRIDGE_URL = previous;
    }
  });

  it("rejects a non-http bridge url", async () => {
    const { whatsappBridgeUrl } = await import("@/lib/apps/whatsapp");
    const previous = process.env.QUBE_WHATSAPP_BRIDGE_URL;
    process.env.QUBE_WHATSAPP_BRIDGE_URL = "ftp://example.test";
    try {
      assert.equal(whatsappBridgeUrl(), null);
    } finally {
      if (previous === undefined) delete process.env.QUBE_WHATSAPP_BRIDGE_URL;
      else process.env.QUBE_WHATSAPP_BRIDGE_URL = previous;
    }
  });

  it("normalises a trailing slash", async () => {
    const { whatsappBridgeUrl } = await import("@/lib/apps/whatsapp");
    const previous = process.env.QUBE_WHATSAPP_BRIDGE_URL;
    process.env.QUBE_WHATSAPP_BRIDGE_URL = "http://127.0.0.1:8787/";
    try {
      assert.equal(whatsappBridgeUrl(), "http://127.0.0.1:8787");
    } finally {
      if (previous === undefined) delete process.env.QUBE_WHATSAPP_BRIDGE_URL;
      else process.env.QUBE_WHATSAPP_BRIDGE_URL = previous;
    }
  });
});
