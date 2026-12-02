/**
 * Documentation must describe the app that exists.
 *
 * These checks are deliberately narrow: the claims that the refactor changed —
 * one session, the page names, where apps are connected — are the ones a stale
 * sentence would get wrong.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const readme = read("README.md");
const flat = (text: string) => text.replace(/\s+/g, " ");
const readmeFlat = flat(readme);
const conversations = read("docs/conversations.md");
const architecture = read("docs/architecture.md");
const terms = read("TERMS.md");
const privacy = read("PRIVACY.md");

describe("README", () => {
  it("describes one conversation, not a chat list", () => {
    assert.match(readmeFlat, /\*\*one conversation\*\*/i);
    assert.match(readmeFlat, /no chat list/);
    assert.match(readmeFlat, /background session/);
  });

  it("names the pages that exist", () => {
    for (const page of ["Apps", "Providers", "Schedule", "Goals", "Vault"]) {
      assert.ok(readme.includes(page), `README omits ${page}`);
    }
  });

  it("no longer points at removed settings tabs", () => {
    assert.ok(!readme.includes("Settings → Connectors"));
    assert.ok(!readme.includes("Settings → Tasks"));
  });
});

describe("conversation guide", () => {
  it("explains the single session and the handoff", () => {
    assert.match(conversations, /Qube has one conversation/);
    assert.match(conversations, /background session/);
    assert.match(conversations, /never slow down a message you just sent/);
  });

  it("explains goals and tasks as separate things", () => {
    assert.match(conversations, /A \*\*goal\*\* is what you want done/);
    assert.match(conversations, /Goals never repeat/);
  });
});

describe("architecture", () => {
  it("documents the main/secondary split", () => {
    assert.match(architecture, /lib\/pi\/session-role\.ts/);
    assert.match(architecture, /labelled `main`/);
    assert.match(architecture, /`secondary` session/);
  });

  it("no longer points at deleted files", () => {
    for (const removed of ["thread-store", "qube-sidebar", "onboarding-dialog", "thread-list.tsx"]) {
      assert.ok(!architecture.includes(removed), `architecture still mentions ${removed}`);
    }
  });
});

describe("legal documents", () => {
  it("call the feature Apps while keeping the defined term", () => {
    assert.match(terms, /"Connector" \/ "App"/);
    assert.match(privacy, /App authorizations/);
  });

  it("say which apps do not go through the integration partner", () => {
    assert.match(terms, /GitHub App/);
    assert.match(terms, /Telegram/);
    assert.match(privacy, /owner-only file permissions/);
  });

  it("cover notifications and voice", () => {
    assert.match(privacy, /### 6\.3 Desktop notifications and voice/);
    assert.match(privacy, /lock screen/);
    assert.match(privacy, /speech synthesis/);
  });
});

describe("deleted code stays deleted", () => {
  it("removes the multi-chat UI", () => {
    for (const path of [
      "components/chat/qube-sidebar.tsx",
      "components/chat/chat-search-dialog.tsx",
      "components/assistant-ui/thread-list.tsx",
      "components/shared/onboarding-dialog.tsx",
      "components/chat/mascot/MascotMini.tsx",
      "lib/chat/thread-store.ts",
      "lib/chat/thread-unread.ts",
    ]) {
      assert.equal(existsSync(join(ROOT, path)), false, `${path} should be gone`);
    }
  });
});
