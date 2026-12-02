/**
 * Compaction is now a module with two named entry points. These checks keep the
 * two things that were easy to get wrong in the loop: the transcript marker's
 * shape, and the rule that a "recovered" result must actually have dropped
 * something.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { compactionChunk } from "@/lib/pi/turn-compaction";

const ROOT = process.cwd();
const harness = readFileSync(join(ROOT, "lib/pi/harness.ts"), "utf8");
const module = readFileSync(join(ROOT, "lib/pi/turn-compaction.ts"), "utf8");

describe("compaction marker", () => {
  it("is the data part the transcript renders", () => {
    const chunk = compactionChunk({
      freshSummary: true,
      hardCut: true,
      retried: false,
      stats: { keptMessages: 12, droppedMessages: 30 },
    }) as { type: string; data: Record<string, unknown> };
    assert.equal(chunk.type, "data-compaction");
    assert.equal(chunk.data.compacted, true);
    assert.equal(chunk.data.freshSummary, true);
    assert.equal(chunk.data.hardCut, true);
    assert.equal(chunk.data.retried, false);
    assert.equal(chunk.data.keptMessages, 12);
    assert.equal(chunk.data.droppedMessages, 30);
  });

  it("never marks a compaction the user did not get", () => {
    const chunk = compactionChunk({ freshSummary: false, stats: {} }) as { data: Record<string, unknown> };
    assert.equal(chunk.data.freshSummary, false);
  });
});

describe("compaction module", () => {
  it("exposes preflight and overflow recovery", () => {
    assert.match(module, /export async function preflightCompaction/);
    assert.match(module, /export async function overflowCompaction/);
  });

  it("refuses a recovery that dropped nothing", () => {
    assert.match(module, /if \(!rec\.compacted \|\| rec\.messages\.length >= input\.messages\.length\) return null/);
  });

  it("re-injects the manifest only when it actually compacted", () => {
    assert.match(module, /if \(!compacted\) return systemPrompt/);
  });

  it("never throws out of either path", () => {
    const catches = (module.match(/catch \(e: any\)/g) ?? []).length;
    assert.ok(catches >= 2, "both entry points swallow failures");
    assert.match(module, /non-fatal/);
  });

  it("left the harness", () => {
    assert.ok(!harness.includes("maybeCompactMessages"), "the harness no longer calls compaction directly");
    assert.ok(!harness.includes("buildContextManifest"), "nor builds the manifest itself");
    assert.match(harness, /preflightCompaction\(/);
    assert.match(harness, /overflowCompaction\(/);
    assert.match(harness, /compactionChunk\(/);
  });
});
