/** The editor normalizes local images to a small JPEG before storing them. */
export const CARD_ARTWORK_MAX_BYTES = 256 * 1024;
export const CARD_ARTWORK_JPEG_PREFIX = "data:image/jpeg;base64,";

export function vaultCardArtworkUrl(id: string, updatedAt: number): string {
  return `/api/vault/card-artwork?id=${encodeURIComponent(id)}&v=${updatedAt}`;
}
