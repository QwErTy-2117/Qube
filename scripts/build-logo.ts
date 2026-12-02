#!/usr/bin/env tsx
/**
 * Render the Qube mark to the files the app and docs need.
 *
 * The mark is defined once in lib/brand/qube-mark.ts; this script turns it into
 * an SVG (crisp at any size) and the PNGs the installer and older surfaces
 * expect. Run with `npx tsx scripts/build-logo.ts` after changing the mark.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { qubeLogoSvg } from "../lib/brand/qube-mark";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const svgTile = qubeLogoSvg("tile");
const svgMark = qubeLogoSvg("mark");

mkdirSync(join(root, "public"), { recursive: true });
writeFileSync(join(root, "public/qube-mark.svg"), svgTile);
writeFileSync(join(root, "public/qube-mark-transparent.svg"), svgMark);

function png(svg: string, size: number, target: string): void {
  const tmp = join(root, "public", `.tmp-${size}.svg`);
  writeFileSync(tmp, svg);
  try {
    execFileSync("magick", ["-background", "none", "-density", "384", tmp, "-resize", `${size}x${size}`, target], {
      stdio: "pipe",
    });
  } finally {
    rmSync(tmp, { force: true });
  }
}

png(svgTile, 512, join(root, "public/logo.png"));
png(svgTile, 192, join(root, "public/logo-192.png"));
png(svgMark, 512, join(root, "public/logo-transparent.png"));

console.log("[logo] wrote public/qube-mark.svg, public/logo.png (512), public/logo-192.png, public/logo-transparent.png");
