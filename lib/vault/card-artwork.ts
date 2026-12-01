/** Generate a repeatable design from the vault's randomly assigned item ID. */
export function vaultCardArtwork(id: string) {
  let seed = 2166136261;
  for (const char of id) {
    seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  }

  // Mix the full ID before sampling so nearby IDs don't look alike.
  seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b);
  seed = Math.imul(seed ^ (seed >>> 13), 0xc2b2ae35);
  seed = (seed ^ (seed >>> 16)) >>> 0;

  const hue = seed % 360;
  const accentHue = (hue + 25 + ((seed >>> 16) % 100)) % 360;
  return {
    background: `hsl(${hue} 55% 13%)`,
    highlight: `hsl(${accentHue} 65% 21%)`,
    accent: `hsl(${accentHue} 85% 72%)`,
    angle: 105 + ((seed >>> 24) % 101),
    offset: 65 + ((seed >>> 11) % 85),
    rotation: -32 + ((seed >>> 4) % 65),
    motif: (seed >>> 9) % 3,
  };
}
