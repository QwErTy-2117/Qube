/**
 * The two details this module exists for: which provider key reasoning effort
 * goes under, and when a prompt-cache key is set. Both were easy to get wrong
 * per provider, so they are tested per provider.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { buildProviderOptions } from "@/lib/pi/model-wiring";

const harness = readFileSync(join(process.cwd(), "lib/pi/harness.ts"), "utf8");

describe("provider options", () => {
  it("sends reasoning effort under the SDK's key, not the provider id", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "deepseek", reasoningEffort: "high" }), {
      openai: { reasoningEffort: "high" },
    });
    assert.deepEqual(buildProviderOptions({ providerId: "groq", reasoningEffort: "low" }), {
      openai: { reasoningEffort: "low" },
    });
    assert.deepEqual(buildProviderOptions({ providerId: "anthropic", reasoningEffort: "medium" }), {
      openai: { reasoningEffort: "medium" },
    });
  });

  it("uses the Mistral key for Mistral", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "mistral", reasoningEffort: "high" }), {
      mistral: { reasoningEffort: "high" },
    });
  });

  it("sends nothing when effort is off or absent", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "openai", reasoningEffort: "off" }), {});
    assert.deepEqual(buildProviderOptions({ providerId: "openai" }), {});
  });

  it("pins the prompt cache to the conversation", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "openai", threadId: "thread_1" }), {
      openai: { promptCacheKey: "thread_1", promptCacheRetention: "24h" },
    });
  });

  it("combines effort and cache without losing either", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "deepseek", reasoningEffort: "high", threadId: "t" }), {
      openai: { reasoningEffort: "high", promptCacheKey: "t", promptCacheRetention: "24h" },
    });
  });

  it("never sends a cache key to Mistral", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "mistral", threadId: "t" }), {});
  });

  it("needs no cache key without a conversation", () => {
    assert.deepEqual(buildProviderOptions({ providerId: "openai" }), {});
  });
});

describe("harness wiring", () => {
  it("delegates instead of mapping options inline", () => {
    assert.match(harness, /wireModel\(/);
    assert.ok(!harness.includes("promptCacheKey"), "the cache key is set in one place only");
    assert.ok(!harness.includes("reasoningEffort: effort"), "effort is mapped in one place only");
  });
});
