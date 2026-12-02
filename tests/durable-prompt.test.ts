import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDurableRolePrompt, buildQubeExtension, buildQubePromptSection } from "@/lib/pi/durable-prompt";

const DURABLE_TOOLS = [
  "read_file", "write_file", "edit_file", "delete_file", "list_directory", "present_file",
  "run_command", "web_search", "web_fetch", "TodoWrite", "subagent", "read_memory", "save_memory",
];

describe("durable prompt", () => {
  it("names exactly the tools that exist, nothing else", () => {
    const out = buildQubePromptSection();
    for (const t of DURABLE_TOOLS) assert.match(out, new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), t);
    assert.doesNotMatch(out, /browser_navigate/);
    assert.doesNotMatch(out, /ask_question/);
  });

  it("renders the user block only when profile set", () => {
    assert.doesNotMatch(buildQubePromptSection(), /## User/);
    const withUser = buildQubePromptSection({ userName: "Ada", userAbout: "Likes concise answers" });
    assert.match(withUser, /Name: Ada/);
    assert.match(withUser, /concise answers/);
  });

  it("is deterministic for prompt-cache stability", () => {
    assert.equal(buildQubePromptSection(), buildQubePromptSection());
  });

  it("registers as the qube extension", () => {
    const ext = buildQubeExtension() as { name: string; sections: unknown[] };
    assert.equal(ext.name, "qube");
    assert.equal(ext.sections.length, 1);
  });
});

describe("durable role prompt", () => {
  it("gives a main conversation the handoff rule and the answer discipline", () => {
    const prompt = buildDurableRolePrompt("main");
    assert.match(prompt, /## One conversation, one job/);
    assert.match(prompt, /belongs to a background session/);
    assert.match(prompt, /## Answer style/);
    assert.match(prompt, /never a progress update on its own/);
    assert.ok(!prompt.includes("## Background session"), "a main conversation is not a background one");
  });

  it("gives a background conversation the work it must carry forward", () => {
    const prompt = buildDurableRolePrompt("secondary");
    assert.match(prompt, /## Background session/);
    assert.match(prompt, /Heartbeat work/);
    assert.ok(!prompt.includes("## One conversation, one job"));
  });

  it("defaults an unlabelled conversation to main", () => {
    assert.equal(buildDurableRolePrompt(undefined), buildDurableRolePrompt("main"));
  });

  it("shares its text with the streaming harness", async () => {
    const { MAIN_SESSION_SECTION, ANSWER_STYLE_SECTION } = await import("@/lib/pi/system-prompt");
    const prompt = buildDurableRolePrompt("main");
    assert.ok(prompt.startsWith(MAIN_SESSION_SECTION));
    assert.ok(prompt.endsWith(ANSWER_STYLE_SECTION));
  });
});
