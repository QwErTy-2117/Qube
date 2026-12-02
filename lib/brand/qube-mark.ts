/**
 * The Qube mark, as data.
 *
 * The logo used to be a single 1,391px raster that had to be re-cut for every
 * size (favicon, sidebar, installer, docs). This is the same body the mascot
 * draws — a rounded cube with two tall eyes — expressed as geometry so any size
 * is sharp and every surface shows the identical mark.
 *
 * It is deliberately not a React component: the icon routes need a file, and the
 * raster build needs the same numbers. `scripts/build-logo.mjs` renders it to
 * SVG and PNG from here.
 */

export const QUBE_MARK = {
  /** Rounded-cube body, in a 64-unit viewBox. */
  body: { x: 7, y: 9.5, width: 50, height: 45, radius: 15.5 },
  eyes: [
    { x: 20.2, y: 22.5, width: 5.2, height: 8.2, radius: 2.6 },
    { x: 38.6, y: 22.5, width: 5.2, height: 8.2, radius: 2.6 },
  ],
  colors: {
    bodyFrom: "#2b302d",
    bodyTo: "#151917",
    eye: "#f6f7f4",
    /** Surface behind the mark in the tile variant. */
    tile: "#f4f6f4",
    /** The body is inset so the mark breathes inside the tile. */
    tileInset: 6,
  },
  viewBox: 64,
} as const;

export type QubeMarkVariant = "mark" | "tile";

/**
 * The mark as an SVG string.
 *
 * `mark` is the mascot alone, transparent — for favicons and inline use.
 * `tile` puts it on a rounded background with the app's own surface colour, so
 * a small icon reads as one object instead of a floating shape.
 */
export function qubeLogoSvg(variant: QubeMarkVariant = "tile"): string {
  const { body, eyes, colors, viewBox } = QUBE_MARK;
  const eyeMarkup = eyes
    .map(
      (eye) =>
        `<rect x="${eye.x}" y="${eye.y}" width="${eye.width}" height="${eye.height}" rx="${eye.radius}" fill="${colors.eye}"/>`,
    )
    .join("");

  const bodyMarkup = `<rect x="${body.x}" y="${body.y}" width="${body.width}" height="${body.height}" rx="${body.radius}" fill="url(#body)"/>
    <rect x="${body.x}" y="${body.y}" width="${body.width}" height="${body.height}" rx="${body.radius}" fill="url(#gloss)"/>`;

  const tile = variant === "tile";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBox} ${viewBox}" width="${viewBox}" height="${viewBox}" role="img" aria-label="Qube">
  <defs>
    <linearGradient id="body" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0%" stop-color="${colors.bodyFrom}"/>
      <stop offset="100%" stop-color="${colors.bodyTo}"/>
    </linearGradient>
    <radialGradient id="gloss" cx="0.3" cy="0.18" r="0.55">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  ${tile ? `<rect x="0" y="0" width="${viewBox}" height="${viewBox}" rx="14" fill="${colors.tile}"/>` : ""}
  <g${tile ? ` transform="translate(${colors.tileInset} ${colors.tileInset}) scale(${(viewBox - colors.tileInset * 2) / viewBox})"` : ""}>
  ${bodyMarkup}
  ${eyeMarkup}
  </g>
</svg>
`;
}
