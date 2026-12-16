import { getLiveFacebookAnalytics, getLiveTikTokAnalytics } from "@/lib/live-analytics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type PlatformResult =
  | { ok: true; data: Awaited<ReturnType<typeof getLiveFacebookAnalytics>> }
  | { ok: false; error: string };

function settledResult(result: PromiseSettledResult<Awaited<ReturnType<typeof getLiveFacebookAnalytics>>>): PlatformResult {
  if (result.status === "fulfilled") return { ok: true, data: result.value };
  return {
    ok: false,
    error: result.reason instanceof Error ? result.reason.message : "The analytics provider could not be reached.",
  };
}

async function refresh() {
  const [facebook, tiktok] = await Promise.allSettled([
    getLiveFacebookAnalytics(),
    getLiveTikTokAnalytics(),
  ]);
  const body = {
    requestedAt: new Date().toISOString(),
    facebook: settledResult(facebook),
    tiktok: settledResult(tiktok),
  };
  const status = body.facebook.ok || body.tiktok.ok ? 200 : 503;
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function POST() {
  return refresh();
}
