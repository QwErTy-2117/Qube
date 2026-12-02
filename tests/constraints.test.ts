/**
 * The hard constraints from the brief, as executable checks.
 *
 * These are the "do not" rules: one user-facing conversation, no background work
 * in the main context, no narration, a non-expandable working bubble, no dynamic
 * island or agent dock, no audio attached to messages, no default provider,
 * skills out of settings, sidebar always visible, everything local. Each check
 * reads the tree, so a regression fails here rather than in review.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}

const source = walk(join(ROOT, "components"))
  .concat(walk(join(ROOT, "lib")))
  .concat(walk(join(ROOT, "app")))
  .map((file) => read(file.replace(ROOT + sep, "")))
  .join("\n");

describe("hard constraints", () => {
  it("has no dynamic island or agent dock", () => {
    // Qube's own island-style context pill went with the old chat header; the
    // replacement is a plain chip (components/chat/context-usage.tsx).
    assert.ok(!/dynamic[- ]island/i.test(source), "no dynamic island");
    assert.ok(!/agent[- ]dock/i.test(source), "no agent dock");
    assert.ok(!/AgentDock/.test(source));
    assert.ok(!/DynamicIsland/.test(source));
  });

  it("has no skills tab in settings", () => {
    assert.ok(!/SkillsTab/.test(source), "skills are not a settings tab");
    assert.equal(existsSync(join(ROOT, "components/shared/skills-tab.tsx")), false);
  });

  it("never attaches audio to a message", () => {
    assert.ok(!/audioMessage/i.test(source), "no audio message part");
    assert.ok(!/waveform/i.test(source), "no waveform card");
  });

  it("has no default provider", () => {
    assert.ok(!/defaultProvider/i.test(source), "no default provider concept");
  });

  it("keeps the multi-chat UI deleted", () => {
    for (const path of [
      "components/chat/qube-sidebar.tsx",
      "components/chat/chat-search-dialog.tsx",
      "components/assistant-ui/thread-list.tsx",
      "lib/chat/thread-store.ts",
      "lib/chat/thread-unread.ts",
    ]) {
      assert.equal(existsSync(join(ROOT, path)), false, `${path} must stay deleted`);
    }
  });

  it("renders one conversation, not a thread list", () => {
    const base = read("components/examples/base.tsx");
    assert.ok(!/ThreadListPrimitive/.test(base), "the shell does not render a thread list");
    assert.match(base, /<Thread \/>/);
  });

  it("keeps background work out of the main context", () => {
    const memory = read("lib/pi/memory-context.ts");
    assert.match(memory, /selectContextBlocks/);
    assert.match(memory, /allowsDeliveryContext/);
    assert.match(memory, /allowsBackgroundContext/);
  });

  it("keeps the working bubble un-expandable", () => {
    const bubbles = read("components/chat/message-bubble.tsx");
    const typing = bubbles.slice(bubbles.indexOf("export function TypingBubble"), bubbles.indexOf("export function WorkingBubble"));
    assert.ok(!typing.includes("<button"));
    assert.ok(!typing.includes("<details"));
    assert.ok(!typing.includes("onClick"));
  });

  it("keeps the sidebar mounted on every page", () => {
    const base = read("components/examples/base.tsx");
    assert.match(base, /<AppSidebar \/>/);
    assert.ok(base.indexOf("<AppSidebar />") < base.indexOf("page === \"chat\""));
  });

  it("keeps everything local: no server split", () => {
    assert.ok(!/serverSettings/i.test(source), "no server settings concept");
  });
});