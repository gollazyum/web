import { countStatNow } from "@/lib/site-stats";
import { kstDay } from "@/lib/visit";

// 방문 1번 (관리자 통계). 날짜별 숫자만 1 올린다 (IP·기기 번호는 저장하지 않는다).
// 같은 접속 주소는 하루 20번까지만 센다 (서버 메모리, 비정상 반복 방어)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const seen = new Map<string, number>();
const MAX_PER_IP = 20;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { first?: unknown } | null;
  const ua = req.headers.get("user-agent") ?? "";
  if (/bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(ua)) return Response.json({ ok: true });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "-";
  const k = `${kstDay()}|${ip}`;
  const n = (seen.get(k) ?? 0) + 1;
  if (seen.size > 20_000) seen.clear();
  seen.set(k, n);
  if (n > MAX_PER_IP) return Response.json({ ok: true });
  // 2026-12-07 수정 2-5: 응답 전에 기록을 끝낸다 (after 에 맡기지 않는다). 실패하면 503 → 브라우저가 오늘 날짜를 저장하지 않고 다음에 다시 보낸다
  const ok = await countStatNow(["visit", ...(body?.first === true ? (["visit_new"] as const) : [])]);
  return Response.json({ ok }, { status: ok ? 200 : 503 });
}
