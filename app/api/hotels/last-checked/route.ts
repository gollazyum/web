import { DATE, today } from "@/lib/serpapi";
import { sb, supabaseOn } from "@/lib/supabase-server";
import { pickLast, type LastRow } from "@/lib/last-checked";

// 목록 숙소들의 '마지막 확인가' (서버 가격 기록만 읽는다, 외부 유료 조회 0회).
// 이 기기에 확인가가 없을 때 12시간이 지난 값이라도 먼저 보여 주고, 다시 확인은 화면 위 몇 곳만 한다 (components/trip/prices.ts).
// 성인만 · 1객실 검색만 기록이 있어 그 밖의 조건은 빈 목록
export const runtime = "nodejs";

const MAX_TOKENS = 60;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const tokens = Array.isArray(body?.tokens) ? [...new Set(body.tokens.filter((t): t is string => typeof t === "string" && !!t && t.length <= 500))].slice(0, MAX_TOKENS) : [];
  const checkIn = typeof body?.checkIn === "string" ? body.checkIn : "";
  const checkOut = typeof body?.checkOut === "string" ? body.checkOut : "";
  const adults = typeof body?.adults === "number" && Number.isInteger(body.adults) && body.adults >= 1 && body.adults <= 9 ? body.adults : 0;
  if (!tokens.length || !DATE.test(checkIn) || !DATE.test(checkOut) || checkIn < today() || !adults) return Response.json({ items: [] });
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);
  if (!(nights >= 1 && nights <= 30) || !supabaseOn()) return Response.json({ items: [] });
  try {
    const inList = `in.(${tokens.map((t) => encodeURIComponent(`"${t.replace(/"/g, "")}"`)).join(",")})`;
    const read = (select: string) => {
      const qs = new URLSearchParams({ select, price_kind: "eq.verified", stay_date: `eq.${checkIn}`, nights: `eq.${nights}`, adults: `eq.${adults}`, total_krw: "gt.0", order: "updated_at.desc", limit: "500" });
      return sb<LastRow[]>(`hotel_price_history?${qs}&property_token=${inList}`);
    };
    const OLD = "property_token,total_krw,nightly_krw,best_vendor,updated_at,is_refundable";
    // 2026-12-07 새 칸(예약처 수·두 번째 총액·무료 취소·확인 시각)을 같이 읽는다. SQL 실행 전이라 칸이 없으면 예전 칸만
    const rows = await read(`${OLD},checked_at,second_total_krw,seller_count,any_free_cancel`).catch(() => read(OLD));
    return Response.json({ items: pickLast(rows ?? [], nights) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ items: [] });
  }
}
