/**
 * The harness is split by concern: error classification, tool assembly and the
 * streaming/lifecycle core. These checks keep the seams honest — a helper that
 * belongs in its own module should not creep back into `harness.ts`.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { formatProviderError } from "@/lib/pi/provider-errors";

const ROOT = process.cwd();
const harness = readFileSync(join(ROOT, "lib/pi/harness.ts"), "utf8");
const assembly = readFileSync(join(ROOT, "lib/pi/tool-assembly.ts"), "utf8");

describe("provider error classification", () => {
  it("names the fix for the common failures", () => {
    assert.match(formatProviderError("401 invalid api key", "openai:gpt"), /rejected the API key/);
    assert.match(formatProviderError("429 rate limit", "deepseek:chat"), /rate-limited/);
    assert.match(formatProviderError("404 not found", "x:y"), /not found on this endpoint/);
    assert.match(formatProviderError("OpenCode says FreeTier", "opencode:big"), /free-tier model/);
  });

  it("explains ChatGPT plan failures without blaming Qube", () => {
    const out = formatProviderError("usage_limit_reached", "chatgpt:gpt-5");
    assert.match(out, /ChatGPT plan's usage limit/);
    assert.match(out, /OpenAI/);
  });

  it("never prefixes twice", () => {
    assert.match(formatProviderError("Error: boom", "x:y", true), /^Error: boom/);
    assert.match(formatProviderError("boom", "x:y", true), /^Error: boom/);
  });
});

describe("tool assembly", () => {
  it("owns the layered toolset", () => {
    for (const layer of ["createPiTools", "createPiAgentTools", "createPiMemoryTools", "loadConnectorTools", "loadMcpTools", "createComputerTools", "applyKernel"]) {
      assert.ok(assembly.includes(layer), `tool-assembly must own ${layer}`);
    }
  });

  it("keeps the fatal/optional split", () => {
    assert.match(assembly, /throw new Error\(`Failed to initialize Pi tools/);
    assert.match(assembly, /non-fatal/);
  });

  it("keeps schema validation without the old rewriting bug", () => {
    assert.match(assembly, /has no inputSchema\/parameters/);
    assert.ok(!assembly.includes("passthrough()"), "schemas must never be replaced");
  });

  it("left the harness", () => {
    for (const moved of ["createPiMemoryTools", "loadConnectorTools", "createComputerTools", "applyKernel("]) {
      assert.ok(!harness.includes(moved), `${moved} should live in tool-assembly`);
    }
    assert.match(harness, /assembleTools\(/);
    assert.match(harness, /from "\.\/provider-errors"/);
  });
});
