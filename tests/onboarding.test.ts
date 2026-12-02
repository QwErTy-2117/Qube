/**
 * First run and the tour.
 *
 * The brief is specific: full screen, step based, providers and apps reuse the
 * real flows, then five blue labels with a jumping mascot. These checks are
 * structural because that is what the requirement is — a shape, not a string.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const firstRun = read("components/onboarding/first-run.tsx");
const tour = read("components/onboarding/tour.tsx");
const base = read("components/examples/base.tsx");
const sidebar = read("components/shell/app-sidebar.tsx");

describe("first run", () => {
  it("is a full-screen flow, not a dialog", () => {
    assert.match(firstRun, /fixed inset-0 z-\[200\] flex flex-col/);
    assert.ok(!firstRun.includes("<Dialog"), "no dialog wrapper");
    assert.ok(!/DialogContent/.test(firstRun));
    assert.equal(existsSync(join(ROOT, "components/shared/onboarding-dialog.tsx")), false, "the old popup is gone");
  });

  it("walks four steps", () => {
    assert.match(
      firstRun,
      /const STEP_TITLES = \["Welcome", "A model", "Your apps", "Ready"\] as const;/,
    );
    assert.match(firstRun, /step < 3/);
    assert.match(firstRun, /step === 3/);
  });

  it("reuses the real provider connection flow", () => {
    assert.match(firstRun, /from "@\/lib\/providers\/connections"/);
    for (const fn of ["discoverModels", "saveProviders", "upsertProvider", "toProviderModels"]) {
      assert.ok(firstRun.includes(fn), `missing ${fn}`);
    }
    assert.ok(!firstRun.includes("/api/providers/models"), "it must not re-implement discovery");
  });

  it("points the apps step at the marketplace", () => {
    assert.match(firstRun, /Apps page/);
    assert.match(firstRun, /catalogue/);
  });

  it("records completion, terms and the tour", () => {
    assert.match(firstRun, /localStorage\.setItem\(ONBOARDING_KEY, "true"\)/);
    assert.match(firstRun, /localStorage\.setItem\(TERMS_KEY, "true"\)/);
    assert.match(firstRun, /qube-onboarding-completed/);
    assert.match(firstRun, /qube-terms-accepted/);
  });

  it("gates the first step on the terms", () => {
    assert.match(firstRun, /disabled=\{step === 0 && !terms\}/);
  });

  it("carries the mascot and reduced-motion handling", () => {
    assert.match(firstRun, /<QubeMascot/);
    assert.match(firstRun, /prefers-reduced-motion/);
  });
});

describe("tour", () => {
  it("has five blue labels with a jumping mascot", () => {
    const stops = tour.match(/target: "/g) ?? [];
    assert.equal(stops.length, 5, "five stops");
    assert.match(tour, /bg-\[#2f7cf6\]/, "the label is blue");
    assert.match(tour, /qube-tour-hop/);
    assert.match(tour, /<QubeMascot/);
  });

  it("points at targets that exist in the shell", () => {
    for (const target of ["sidebar", "composer", "goals", "model", "settings"]) {
      assert.ok(tour.includes(`target: "${target}"`), `tour misses ${target}`);
      const found =
        base.includes(`data-tour="${target}"`) || sidebar.includes(`data-tour="${target}"`);
      assert.ok(found, `nothing in the shell is marked data-tour="${target}"`);
    }
  });

  it("highlights the target instead of covering it", () => {
    assert.match(tour, /boxShadow: "0 0 0 9999px rgba\(8, 10, 12, 0\.55\)"/);
    assert.match(tour, /ring-\[#2f7cf6\]/);
  });

  it("can be skipped and remembers that", () => {
    assert.match(tour, /Skip/);
    assert.match(tour, /localStorage\.setItem\(TOUR_KEY, "true"\)/);
  });

  it("handles a missing target by centring the label", () => {
    assert.match(tour, /setRect\(null\)/);
    assert.match(tour, /translate\(-50%, -50%\)/);
  });
});

describe("mounting", () => {
  it("shows first run before the app, then the tour", () => {
    assert.match(base, /<FirstRun/);
    assert.match(base, /setFirstRun\(false\);\s*\n\s*setTour\(true\);/);
    assert.match(base, /<Tour onDone=\{\(\) => setTour\(false\)\} \/>/);
  });

  it("never shows first run to someone who finished it", () => {
    assert.match(base, /if \(!localStorage\.getItem\("qube-onboarding-completed"\)\) setFirstRun\(true\)/);
  });
});
