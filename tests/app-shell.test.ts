/**
 * Shell contracts: which URL is which page, and the sidebar's geometry.
 * These are the numbers the reference shell uses, so a stray edit is caught
 * here rather than by eye.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_NAV, pageForPathname } from "@/lib/navigation/app-pages";
import {
  SIDEBAR_COLLAPSE_BELOW,
  SIDEBAR_RAIL_WIDTH,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  clampSidebarWidth,
  sidebarWidth,
} from "@/lib/shell/sidebar-store";

describe("pages", () => {
  it("maps each route to its page", () => {
    assert.equal(pageForPathname("/"), "chat");
    assert.equal(pageForPathname(""), "chat");
    assert.equal(pageForPathname(null), "chat");
    assert.equal(pageForPathname("/apps"), "apps");
    assert.equal(pageForPathname("/providers"), "providers");
    assert.equal(pageForPathname("/schedule"), "schedule");
    assert.equal(pageForPathname("/goals"), "goals");
    assert.equal(pageForPathname("/vault"), "vault");
  });

  it("keeps a deep link on its own page and anything unknown on the chat", () => {
    assert.equal(pageForPathname("/apps/"), "apps");
    assert.equal(pageForPathname("/goals/goal_123"), "goals");
    assert.equal(pageForPathname("/chat/thread_1"), "chat");
    assert.equal(pageForPathname("/nope"), "chat");
  });

  it("never maps a page to another page's prefix", () => {
    // /vaulting must not be read as /vault.
    assert.equal(pageForPathname("/vaulting"), "chat");
    assert.equal(pageForPathname("/apps-archive"), "chat");
  });

  it("exposes exactly the pages the sidebar shows, each with a real href", () => {
    assert.deepEqual(
      APP_NAV.map((entry) => entry.id),
      ["apps", "providers", "schedule", "goals", "vault"],
    );
    for (const entry of APP_NAV) {
      assert.equal(pageForPathname(entry.href), entry.id);
      assert.ok(entry.label.length > 0);
      assert.ok(entry.description.length > 0);
    }
  });
});

describe("sidebar geometry", () => {
  it("uses the reference dimensions", () => {
    assert.equal(SIDEBAR_WIDTH_DEFAULT, 280);
    assert.equal(SIDEBAR_WIDTH_MIN, 128);
    assert.equal(SIDEBAR_WIDTH_MAX, 400);
    assert.equal(SIDEBAR_RAIL_WIDTH, 88);
    assert.equal(SIDEBAR_COLLAPSE_BELOW, 110);
  });

  it("clamps a drag to the allowed range", () => {
    assert.equal(clampSidebarWidth(10), SIDEBAR_WIDTH_MIN);
    assert.equal(clampSidebarWidth(-4), SIDEBAR_WIDTH_MIN);
    assert.equal(clampSidebarWidth(9999), SIDEBAR_WIDTH_MAX);
    assert.equal(clampSidebarWidth(Number.NaN), SIDEBAR_WIDTH_DEFAULT);
    assert.equal(clampSidebarWidth(240.4), 240);
  });

  it("reserves the rail width when collapsed", () => {
    assert.equal(sidebarWidth(280, true), SIDEBAR_RAIL_WIDTH);
    assert.equal(sidebarWidth(280, false), 280);
    assert.equal(sidebarWidth(900, false), SIDEBAR_WIDTH_MAX);
  });
});

describe("route coverage", () => {
  it("every sidebar page has a route file and a mounted component", () => {
    const root = process.cwd();
    const base = readFileSync(join(root, "components/examples/base.tsx"), "utf8");
    const mounted: Record<string, string> = {
      apps: "<AppsPage />",
      providers: "<ProvidersPage />",
      schedule: "<SchedulePage />",
      goals: "<GoalsPage />",
      vault: "<VaultPage />",
      settings: "<SettingsPage />",
    };
    for (const entry of [...APP_NAV, { id: "settings", href: "/settings" }]) {
      const file = join(root, "app", entry.href.replace(/^\//, ""), "page.tsx");
      assert.ok(existsSync(file), `${entry.href} has a route file`);
      assert.ok(base.includes(mounted[entry.id]!), `${entry.href} is mounted in the shell`);
    }
  });
});

describe("glyph set", () => {
  it("uses the reference icon module for the chrome", () => {
    const glyphs = readFileSync(join(process.cwd(), "components/ui/glyphs.tsx"), "utf8");
    assert.match(glyphs, /from "@hugeicons\/react"/);
    assert.match(glyphs, /from "@hugeicons\/core-free-icons"/);
    for (const name of ["AppsGlyph", "ScheduleGlyph", "GoalsGlyph", "VaultGlyph", "SettingsGlyph", "ChatGlyph"]) {
      assert.ok(glyphs.includes(`export function ${name}`), `missing ${name}`);
    }
  });

  it("keeps provider brand marks on the maker-logo set", () => {
    const icons = readFileSync(join(process.cwd(), "lib/provider-icons.tsx"), "utf8");
    assert.match(icons, /@lobehub\/icons/);
  });

  it("nav rows keep their animated glyphs", () => {
    const sidebar = readFileSync(join(process.cwd(), "components/shell/app-sidebar.tsx"), "utf8");
    assert.match(sidebar, /<SettingsGlyph size=\{18\} \/>/);
    assert.match(sidebar, /<ChatGlyph size=\{16\} \/>/);
  });
});
