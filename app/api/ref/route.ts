import { kstDate } from "@/lib/booking-watch";
import { validRef } from "@/lib/referral";
import { rpc, supabaseOn } from "@/lib/supabase-server";

// 초대 링크 집계: 코드별·날짜별 숫자만 1 올린다 (IP·기기 번호는 저장하지 않는다). 같은 접속 주소는 하루 30번까지만 센다 (서버 메모리)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const seen = new Map<string, number>();
const MAX_PER_IP = 30;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { code?: unknown; kind?: unknown } | null;
  const kind = body?.kind === "join" ? "join" : body?.kind === "visit" ? "visit" : null;
  if (!validRef(body?.code) || !kind) return Response.json({ error: "bad_request" }, { status: 400 });
  const day = kstDate(Date.now());
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "-";
  const k = `${day}|${ip}`;
  const n = (seen.get(k) ?? 0) + 1;
  seen.set(k, n);
  if (seen.size > 5000) seen.clear();
  if (n > MAX_PER_IP || !supabaseOn()) return Response.json({ ok: true });
  await rpc("increment_referral", { p_code: body.code, p_kind: kind, p_day: day }).catch(() => {});
  return Response.json({ ok: true });
}
