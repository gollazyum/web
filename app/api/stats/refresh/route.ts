import { writePaidLog } from "@/lib/paid-log";

// 손님이 누른 '다시 확인'(여러 숙소 한 번에)의 결과 요약 한 줄 (2026-12-07 수정 2-6).
// 실제 유료 호출은 숙소마다 /api/hotels/prices 가 따로 기록한다(caller_type=user_refresh). 여기는 "N곳 요청 · M곳 성공 · K곳 실패"만 남긴다.
// 숫자만 받는다 (숙소·IP·기기 정보는 저장하지 않는다). 같은 접속 주소는 10분에 20번까지만
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const seen = new Map<string, { n: number; reset: number }>();
const int = (v: unknown, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : null);

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const requested = int(body?.requested, 200);
  const ok = int(body?.ok, 200);
  const failed = int(body?.failed, 200);
  if (!requested || ok === null || failed === null || ok + failed > requested) return Response.json({ error: "bad_request" }, { status: 400 });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "-";
  const now = Date.now();
  const e = seen.get(ip);
  if (!e || e.reset < now) {
    if (seen.size > 5_000) seen.clear();
    seen.set(ip, { n: 1, reset: now + 10 * 60_000 });
  } else if (++e.n > 20) return Response.json({ ok: true });
  writePaidLog([{ caller_type: "user_refresh", target: "hotel_verified", engine: "google_hotels", status: "summary", saved_rows: null, error: failed ? `failed_${failed}` : null, cond: null, ms: null, requested, failed }]);
  console.info("[refresh-summary]", JSON.stringify({ requested, ok, failed }));
  return Response.json({ ok: true });
}
