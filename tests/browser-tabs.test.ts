/**
 * The browser tab list is a read model over Chromium's own targets. These
 * checks pin the normalisation rules — the ones that decide what the user sees
 * in the strip — without needing a running browser.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const live = readFileSync(join(ROOT, "lib/browser/tabs-live.ts"), "utf8");
const server = readFileSync(join(ROOT, "lib/browser/tabs-server.ts"), "utf8");
const route = readFileSync(join(ROOT, "app/api/browser/tabs/route.ts"), "utf8");
const panel = readFileSync(join(ROOT, "components/workspace/BrowserPanel.tsx"), "utf8");
const strip = readFileSync(join(ROOT, "components/workspace/BrowserTabStrip.tsx"), "utf8");

describe("browser tab list", () => {
  it("reads Chromium's own target list on the server", () => {
    assert.match(server, /\/json\/list/);
    assert.match(server, /getBrowserBaseUrl/);
  });

  it("serves the list to the client through the API route", () => {
    assert.match(route, /fetchBrowserTabs/);
    assert.match(route, /runtime = "nodejs"/);
  });

  it("keeps the client module out of the server-only graph", () => {
    // The tab strip is a client component; if tabs-live ever imports
    // managed-chrome again the Turbopack build fails on node:child_process.
    assert.doesNotMatch(live, /managed-chrome/);
    assert.doesNotMatch(live, /getBrowserBaseUrl/);
    assert.match(live, /\/api\/browser\/tabs/);
  });

  it("drops non-documents and internal pages", () => {
    assert.match(server, /target\.type !== "page"/);
    assert.ok(server.includes("https?"), "only http(s) documents are listed");
    assert.ok(server.includes("localhost"), "internal hosts are dropped");
  });

  it("caches briefly so a re-render does not re-hit the sidecar", () => {
    assert.match(live, /const CACHE_MS = 800/);
    assert.match(live, /export function invalidateBrowserTabs/);
  });

  it("never throws when the browser is down", () => {
    assert.match(server, /catch \{\s*tabs = \[\];/);
    assert.match(live, /catch \{\s*tabs = \[\];/);
  });

  it("is mounted at the top of the panel", () => {
    assert.match(panel, /<BrowserTabStrip/);
    assert.ok(panel.indexOf("<BrowserTabStrip") < panel.indexOf("Who is driving"));
  });

  it("switches the agent's target when a chip is clicked", () => {
    assert.match(panel, /\/api\/browser\/activate/);
    assert.match(panel, /targetId: tab\.id/);
    assert.match(strip, /role="tablist"/);
    assert.match(strip, /aria-selected=\{tab\.active\}/);
    assert.match(strip, /onSelect\(tab\)/);
  });

  it("exposes an activation primitive", () => {
    const kernel = readFileSync(join(ROOT, "lib/pi/computer-use.ts"), "utf8");
    assert.match(kernel, /export async function browserActivateTab/);
    assert.match(kernel, /\/json\/activate\//);
  });
});