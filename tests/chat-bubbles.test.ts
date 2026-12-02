/**
 * The working state is specified exactly: one ordinary message bubble with
 * three dots, never expandable, no step list, no "working on it" text. These
 * are structural checks on the component that renders it, because the rule is
 * about what must never appear.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd());
// Windows checkouts carry CRLF; the structural slices below match LF text.
const bubbles = readFileSync(join(ROOT, "components/chat/message-bubble.tsx"), "utf8").replace(/\r\n/g, "\n");
const base = readFileSync(join(ROOT, "components/examples/base.tsx"), "utf8").replace(/\r\n/g, "\n");

function block(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `could not slice ${start}`);
  return source.slice(from, to);
}

describe("typing bubble", () => {
  const typing = block(bubbles, "export function TypingBubble", "export function WorkingBubble");

  it("is a normal bubble: same shell family as a message", () => {
    assert.match(bubbles, /export const BUBBLE =/);
    assert.match(typing, /BUBBLE/);
    assert.match(typing, /AgentGutter/);
  });

  it("shows three dots", () => {
    const dots = block(typing, "qube-typing-dots", "</span>");
    const spans = dots.match(/<span\s*\/>/g) ?? [];
    assert.equal(spans.length, 3, "exactly three dots");
  });

  it("cannot be opened, expanded or acted on", () => {
    for (const forbidden of ["<button", "<details", "<summary", "onClick", "role=\"button\"", "tabIndex"]) {
      assert.ok(!typing.includes(forbidden), `typing bubble must not contain ${forbidden}`);
    }
  });

  it("carries no step list and no 'working on it' copy", () => {
    assert.ok(!/steps?/i.test(typing.replace(/\/\*[\s\S]*?\*\//g, "")));
    assert.doesNotMatch(typing, /Working|working on it/);
  });

  it("is announced as a status, not as a message", () => {
    assert.match(typing, /role="status"/);
    assert.match(typing, /aria-label="Qube is working"/);
  });

  it("disappears once the answer starts streaming", () => {
    const working = block(bubbles, "export function WorkingBubble", "\n}\n");
    assert.match(working, /isRunning/);
    assert.match(working, /hasText/);
    assert.match(working, /if \(!running \|\| hasText\) return null/);
  });
});

describe("chat transcript", () => {
  it("places the typing bubble after the rendered messages", () => {
    const ordered = base.indexOf("<ThreadPrimitive.Messages>") < base.indexOf("<WorkingBubble />");
    assert.ok(ordered, "the working bubble follows the messages");
    assert.equal((base.match(/<WorkingBubble \/>/g) ?? []).length, 1);
  });

  it("renders the agent's avatar in the message gutter", () => {
    assert.match(base, /<AgentGutter \/>/);
    assert.match(base, /max-w-\[min\(100%,720px\)\]/);
  });

  it("has no inline working text left", () => {
    assert.ok(!base.includes("AssistantWorkingIndicator"));
    assert.ok(!base.includes(">Working<"));
  });

  it("keeps the model selector out of the composer and in the header", () => {
    const header = block(base, "<ChatHeader>", "</ChatHeader>");
    assert.match(header, /<ModelPicker \/>/);
    const from = base.indexOf("const ComposerAction: FC");
    const to = base.indexOf("\nconst ", from + 10);
    assert.ok(from >= 0 && to > from, "could not find the composer action block");
    const actions = base.slice(from, to);
    assert.ok(!actions.includes("<ModelPicker />"), "the composer no longer carries the model selector");
  });
});

describe("composer add menu", () => {
  const menu = readFileSync(join(ROOT, "components/chat/composer-add-menu.tsx"), "utf8");

  it("offers file, mention and command", () => {
    assert.match(menu, /Attach a file/);
    assert.match(menu, /Mention/);
    assert.match(menu, /Command/);
    assert.match(menu, /pickFiles/);
    assert.match(menu, /insert\("@ "\)|insert\("@\"\)/);
    assert.match(menu, /insert\("\/"\)/);
  });

  it("is a menu button, not three loose controls", () => {
    assert.match(menu, /aria-haspopup="menu"/);
    assert.match(menu, /role="menu"/);
    assert.match(menu, /role="menuitem"/);
  });

  it("closes on Escape and outside clicks", () => {
    assert.match(menu, /event\.key === "Escape"/);
    assert.match(menu, /pointerdown/);
  });

  it("replaces the bare attachment button in the composer", () => {
    assert.match(base, /<ComposerAddMenu \/>/);
    assert.ok(!base.includes("<ComposerAddAttachment />"));
  });
});
