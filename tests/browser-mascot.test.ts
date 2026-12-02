/**
 * Browser dock and mascot contracts.
 *
 * The browser requirement is a shape: folded, it is a small preview under the
 * goals card that says what it does on hover; opened, it takes the chat's own
 * space and offers a way back. The mascot requirement is negative: 2D, never a
 * 3D renderer, and every state accounted for.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const dock = read("components/workspace/AgentBrowserDock.tsx");
const panel = read("components/workspace/BrowserPanel.tsx");
const base = read("components/examples/base.tsx");
const mascot = read("components/mascot/qube-mascot.tsx");

describe("agent browser", () => {
  it("folds into a small preview that says what it does", () => {
    assert.match(dock, /h-\[124px\] w-\[208px\]/);
    assert.match(dock, /rounded-xl border border-border\/70/);
    assert.match(dock, /Open the agent browser/);
    assert.match(dock, /group-hover:opacity-100/);
    assert.match(dock, /bg-black\/45/, "hovering darkens the preview");
  });

  it("only exists while the browser is folded", () => {
    assert.match(dock, /artifact\?\.kind === "browser" && minimized/);
    assert.match(dock, /setMinimized\(false\)/);
  });

  it("sits under the goals card on the right of the chat", () => {
    const goals = base.indexOf("<GoalsPanel />");
    const browserDock = base.indexOf("<AgentBrowserDock />");
    assert.ok(goals >= 0 && browserDock > goals, "the dock follows the goals panel");
    assert.match(base, /absolute top-\[76px\] right-4/);
  });

  it("opens beside the chat, with a way back", () => {
    assert.match(panel, /const show = open && artifact\?\.kind === "browser" && !minimized;/);
    assert.match(panel, /Return to chat/);
    assert.match(panel, /setMinimized\(true\)/);
    // Beside the chat, not over it: the panel is a sibling with its own width.
    assert.match(panel, /style=\{\{ width \}\}/);
  });

  it("is not a full-screen takeover", () => {
    assert.ok(!panel.includes("fixed inset-0"), "the browser never covers the shell");
  });
});

describe("mascot", () => {
  it("is 2D only", () => {
    assert.ok(!/from "three"|@react-three/.test(mascot), "no 3D renderer");
    assert.ok(!mascot.includes("<canvas"), "no canvas");
    assert.match(mascot, /<svg/);
    assert.equal(existsSync(join(ROOT, "components/chat/mascot/MascotMini.tsx")), false, "the 3D mascot is gone");
    assert.equal(existsSync(join(ROOT, "components/chat/mascot/mascot-geometry.ts")), false);
  });

  it("holds every mood", () => {
    for (const mood of ["idle", "attentive", "thinking", "working", "happy"]) {
      assert.ok(mascot.includes(`"${mood}"`), `missing mood ${mood}`);
    }
    assert.match(mascot, /const happy = mood === "happy"/);
    assert.match(mascot, /const thinking = mood === "thinking"/);
    assert.match(mascot, /const working = mood === "working"/);
  });

  it("reacts to the mascot bus", () => {
    assert.match(mascot, /subscribeMascot/);
    for (const kind of ["jump", "spin", "nod", "giggle"]) {
      assert.ok(mascot.includes(`data-oneshot="${kind}"`), `missing reaction ${kind}`);
    }
  });

  it("respects reduced motion", () => {
    assert.match(mascot, /prefers-reduced-motion/);
    assert.match(mascot, /animation: none !important/);
  });

  it("is the agent beside the bubbles and the way home", () => {
    const bubbles = read("components/chat/message-bubble.tsx");
    assert.match(bubbles, /<QubeMascot size=\{32\} mood=\{running \? "working" : "attentive"\} \/>/);
    assert.match(read("components/shell/app-sidebar.tsx"), /<QubeMascot size=\{28\} \/>/);
  });
});

describe("browser teach bar", () => {
  const teach = read("components/workspace/BrowserTeachBar.tsx");

  it("sends into the same conversation", () => {
    assert.match(teach, /aui\.thread\(\)\.append/);
    assert.match(teach, /Tell Qube what to do here/);
    assert.ok(!teach.includes("/api/chat"), "no second chat endpoint");
  });

  it("keeps what was typed if sending fails", () => {
    assert.match(teach, /setValue\(""\)/);
    assert.ok(teach.indexOf("setValue(\"\")") > teach.indexOf("await aui.thread().append"));
  });
});

describe("browser status", () => {
  const panel = read("components/workspace/BrowserPanel.tsx");

  it("says whether Qube is still in the browser", () => {
    assert.match(panel, /Qube is using the browser/);
    assert.match(panel, /Qube is done here/);
    assert.match(panel, /mood=\{running \? "working" : "idle"\}/);
  });

  it("places the teach bar above the navigation row", () => {
    assert.ok(panel.indexOf("<BrowserTeachBar />") < panel.indexOf("Bottom bar"));
  });
});
