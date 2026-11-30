import { countStat } from "@/lib/site-stats";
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
  countStat("visit");
  if (body?.first === true) countStat("visit_new");
  return Response.json({ ok: true });
}
