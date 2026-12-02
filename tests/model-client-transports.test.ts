/**
 * Every catalog transport must have a client branch. These checks read the
 * client factory, because a provider row that opens a dead connection is worse
 * than one that says it is unsupported.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { POPULAR_PROVIDERS } from "@/lib/providers/catalog";

const ROOT = process.cwd();
const client = readFileSync(join(ROOT, "lib/pi/model-client.ts"), "utf8");

describe("model client transports", () => {
  it("imports the SDK each non-OpenAI transport needs", () => {
    assert.match(client, /import \{ createMistral \} from "@ai-sdk\/mistral"/);
    assert.match(client, /import \{ createAnthropic \} from "@ai-sdk\/anthropic"/);
    assert.match(client, /import \{ createAzure \} from "@ai-sdk\/azure"/);
    assert.match(client, /import \{ createOpenAI \} from "@ai-sdk\/openai"/);
  });

  it("branches for every transport in the catalog", () => {
    const branches: Record<string, RegExp> = {
      anthropic: /provider\.id === "anthropic"/,
      azure: /provider\.id === "azure"/,
      mistral: /provider\.id === "mistral"/,
    };
    for (const [transport, pattern] of Object.entries(branches)) {
      const count = (client.match(new RegExp(pattern.source, "g")) ?? []).length;
      assert.equal(count, 2, `${transport} must branch in both factories (sync and request-scoped)`);
    }
    for (const entry of POPULAR_PROVIDERS) {
      if (entry.transport === "openai" || entry.transport === "local") {
        assert.match(client, /createOpenAI\(\{/, `${entry.id} uses the OpenAI-compatible client`);
      }
    }
  });

  it("recovers an Azure resource name from the stored endpoint", () => {
    assert.ok(client.includes("openai\\.azure\\.com"), "the resource regex is present");
    assert.match(client, /resourceName: resource/);
  });

  it("lets Azure fall back to a full deployment URL", () => {
    assert.match(client, /baseURL \? \{ baseURL \} : \{\}/);
  });
});
