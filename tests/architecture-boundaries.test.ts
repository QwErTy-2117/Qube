/**
 * Layer boundaries.
 *
 * The server and the shared libraries must not depend on React components. A
 * provider type used by an API route belongs with the provider layer; importing
 * a 3,600-line dialog to get it makes the boundary meaningless and drags the UI
 * into the server graph.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

function offenders(dirs: string[]): string[] {
  const found: string[] = [];
  for (const dir of dirs) {
    for (const file of walk(join(ROOT, dir))) {
      const source = readFileSync(file, "utf8");
      if (/from\s+"@\/components\//.test(source)) found.push(file.replace(ROOT + sep, ""));
    }
  }
  return found;
}

describe("architecture boundaries", () => {
  it("libraries do not import React components", () => {
    assert.deepEqual(offenders(["lib"]), []);
  });

  it("API routes do not import React components", () => {
    assert.deepEqual(offenders(["app/api"]), []);
  });

  it("the provider record lives in the provider layer", () => {
    const config = readFileSync(join(ROOT, "lib/providers/config.ts"), "utf8");
    assert.match(config, /export interface ProviderConfig/);
    const connections = readFileSync(join(ROOT, "lib/providers/connections.ts"), "utf8");
    assert.match(connections, /from "@\/lib\/providers\/config"/);
    assert.equal(
      existsSync(join(ROOT, "components/shared/settings-dialog.tsx")),
      false,
      "the settings dialog is gone",
    );
  });
});
