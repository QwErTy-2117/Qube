/**
 * Chat cards and unread state.
 *
 * The question and permission prompts are the two places where Qube stops and
 * asks; they now sit in the agent's card family (same gutter avatar, same
 * radius) while keeping every action they had.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const question = read("components/assistant-ui/question-panel.tsx");
const permission = read("components/assistant-ui/permission-prompt.tsx");
const unread = read("components/chat/unread-watcher.tsx");
const sidebar = read("components/shell/app-sidebar.tsx");

describe("question card", () => {
  it("sits in the agent's card family", () => {
    assert.match(question, /import \{ AgentGutter \} from "@\/components\/chat\/message-bubble"/);
    assert.match(question, /<AgentGutter/);
    assert.match(question, /rounded-\[18px\]/);
  });

  it("stays open until answered", () => {
    assert.match(question, /Qube needs an answer/);
    const code = question.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!code.includes("collapsible"), "the question card is never collapsible");
    assert.ok(!code.includes("<details"), "no expandable disclosure");
    assert.ok(!code.includes("aria-expanded"), "nothing to expand");
  });

  it("keeps every answer path", () => {
    assert.match(question, /respond\(answers\)/);
    assert.match(question, /multiSelect/);
    assert.match(question, /custom/i);
  });
});

describe("permission card", () => {
  it("sits in the agent's card family", () => {
    assert.match(permission, /import \{ AgentGutter \} from "@\/components\/chat\/message-bubble"/);
    assert.match(permission, /<AgentGutter/);
    assert.match(permission, /rounded-\[18px\]/);
  });

  it("keeps allow once, allow always and deny", () => {
    assert.match(permission, /onRespond\(true\)/);
    assert.match(permission, /onRespond\(true, true\)/);
    assert.match(permission, /onRespond\(false\)/);
  });

  it("says nothing has happened yet", () => {
    assert.match(permission, /nothing was sent, deleted, or changed yet/);
  });
});

describe("unread state", () => {
  it("badges the conversation's entry point", () => {
    assert.match(sidebar, /qube-unread-badge/);
    assert.match(sidebar, /useUnreadStore/);
  });

  it("only marks unread when the user is away", () => {
    assert.match(unread, /visibilityState === "hidden"/);
    assert.match(unread, /hasFocus/);
    assert.match(unread, /grew && finished && away/);
  });

  it("clears on focus and mirrors into the window title", () => {
    assert.match(unread, /addEventListener\("focus", seen\)/);
    assert.match(unread, /document\.title = unread/);
  });
});
