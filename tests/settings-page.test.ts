/**
 * The settings page has to carry what the old dialog carried, or deleting the
 * dialog later would quietly remove features. These checks name each migrated
 * capability and its source component.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const page = readFileSync(join(ROOT, "components/settings/settings-page.tsx"), "utf8");

describe("settings page sections", () => {
  it("offers every section the app needs", () => {
    for (const section of ["general", "notifications", "voice", "keyboard", "agents", "providers", "advanced"]) {
      assert.ok(page.includes(`id: "${section}"`), `missing ${section}`);
    }
  });

  it("reuses the real components instead of re-implementing them", () => {
    assert.match(page, /AllowedDirectoriesSection/);
    assert.match(page, /TermsPrivacyContent/);
    assert.match(page, /ChatGPTPreferencesCard/);
  });

  it("clears memory and history through their endpoints", () => {
    assert.match(page, /\/api\/settings\/\$\{which\}/);
    assert.match(page, /void clear\("memories"\)/);
    assert.match(page, /void clear\("sessions"\)/);
  });

  it("hard reset erases, then finishes on the desktop shell", () => {
    assert.match(page, /fetch\("\/api\/reset", \{ method: "POST" \}\)/);
    assert.match(page, /clearClientStorageForHardReset/);
    assert.match(page, /finalizeTauriHardReset/);
    assert.match(page, /relaunchTauriApp/);
    assert.match(page, /Reset Qube/);
    assert.match(page, /Erase everything/);
  });

  it("autostart goes through the Tauri helper", () => {
    assert.match(page, /syncTauriAutostart/);
    assert.match(page, /qube-run-on-start/);
  });

  it("notifications are configurable per category", () => {
    assert.match(page, /NOTIFICATION_CATEGORIES/);
    assert.match(page, /A finished reply/);
    assert.match(page, /A question/);
    assert.match(page, /An approval/);
  });

  it("voice can speak replies without attaching audio", () => {
    assert.match(page, /Read replies out loud/);
    assert.ok(!/audio/i.test(page), "nothing in settings attaches audio to a message");
  });
});

describe("MCP servers", () => {
  const mcp = readFileSync(join(ROOT, "components/settings/mcp-section.tsx"), "utf8");

  it("parses arguments and environment the way the old panel did", () => {
    assert.match(mcp, /export function parseMcpArgs/);
    assert.match(mcp, /export function parseMcpEnv/);
    assert.ok(mcp.includes('"([^"]*)"'), "double quotes are honoured");
    assert.match(mcp, /indexOf\("="\)/);
  });

  it("syncs to the harness and caches locally", () => {
    assert.match(mcp, /fetch\("\/api\/mcp\/sync"/);
    assert.match(mcp, /qube-custom-mcp-servers/);
  });

  it("adds, edits and removes inline", () => {
    assert.match(mcp, /Add a server/);
    assert.match(mcp, /Remove this server\?/);
    assert.equal((mcp.match(/setFormOpen\(true\)/g) ?? []).length >= 2, true);
  });

  it("is mounted on the settings page and no dialog remains", () => {
    const page = readFileSync(join(ROOT, "components/settings/settings-page.tsx"), "utf8");
    assert.match(page, /<McpSection \/>/);
    assert.equal(existsSync(join(ROOT, "components/shared/settings-dialog.tsx")), false);
  });
});

describe("MCP argument parsing", () => {
  it("splits on spaces but keeps quoted values together", async () => {
    const { parseMcpArgs, parseMcpEnv } = await import("@/components/settings/mcp-section");
    assert.deepEqual(parseMcpArgs(""), []);
    assert.deepEqual(parseMcpArgs("  "), []);
    assert.deepEqual(parseMcpArgs("-y server /path"), ["-y", "server", "/path"]);
    assert.deepEqual(parseMcpArgs('-y "server with space" /path'), ["-y", "server with space", "/path"]);
    assert.deepEqual(parseMcpArgs("'single quoted' plain"), ["single quoted", "plain"]);
    assert.deepEqual(parseMcpEnv(""), {});
    assert.deepEqual(parseMcpEnv("A=1\nB = two \n\nbroken"), { A: "1", B: "two" });
    assert.deepEqual(parseMcpEnv("URL=https://x.test/a=b"), { URL: "https://x.test/a=b" });
  });
});
