import { runsInRange } from "@/lib/scheduler/routines";

function parseMs(value: string | null, fallback: number): number {
  const n = value ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const now = Date.now();
    const from = parseMs(url.searchParams.get("from"), now - 7 * 86_400_000);
    const to = parseMs(url.searchParams.get("to"), now + 21 * 86_400_000);
    const runs = await runsInRange(from, to);
    return Response.json({ runs });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
