import { getVaultCardArtwork } from "@/lib/vault/store";
import { VaultUnreadableError } from "@/lib/vault/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export function GET(req: Request): Response {
  const id = new URL(req.url).searchParams.get("id");
  if (!id || id.length > 128) return new Response(null, { status: 400, headers });

  try {
    const artwork = getVaultCardArtwork(id);
    if (!artwork) return new Response(null, { status: 404, headers });
    return new Response(new Uint8Array(artwork), {
      headers: { ...headers, "Content-Type": "image/jpeg", "Cross-Origin-Resource-Policy": "same-origin" },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof VaultUnreadableError ? 409 : 500, headers });
  }
}
