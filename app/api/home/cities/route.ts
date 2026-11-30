import { HOME_PLACES } from "@/lib/home-places";
import { kstToday } from "@/lib/price-history-rows";
import { sb, supabaseOn } from "@/lib/supabase-server";
import { cityLows, placeAliases, type CityRow } from "@/lib/home-cities";
import { DATE } from "@/lib/serpapi";

// 홈 '지금 많이 찾는 관심 여행지' 카드의 "N박 총액 ○원부터" (2026-11-30 조건 맞춤).
// hotel_price_history 에 이미 쌓인 기록만 읽는다 (외부 유료 검색 0회).
// 홈 검색 칸과 똑같은 체크인(stay_date) · 박 수 · 성인 수 조건의 가격만 쓴다. 다른 날짜의 더 싼 값을 끌어오지 않는다.
// 기록이 없는 도시는 빼서 카드에 금액을 쓰지 않는다 (지어내지 않는다). 아동·2객실 이상 검색은 기록이 없어 빈 목록.
// 도시 이름은 기록마다 '오사카'(목록 검색) · 'osaka'(숙소 한 곳 확인)처럼 달라 한·영 이름을 모두 읽는다 (기존 기록은 고치지 않는다)
// - 지금: 최근 2일 안에 기록된 같은 조건 총액 중 가장 낮은 값
// - 지난주: 7~13일 전에 기록된 같은 조건의 가장 낮은 값. 지금이 1% 이상 낮을 때만 pct
export const runtime = "nodejs";

const day = (n: number) => new Date(Date.now() + 9 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

export async function GET(req: Request) {
  const headers = { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=600" };
  const u = new URL(req.url);
  const checkIn = u.searchParams.get("checkIn") ?? "";
  const checkOut = u.searchParams.get("checkOut") ?? "";
  const adults = Number(u.searchParams.get("adults") ?? "2");
  const rooms = Number(u.searchParams.get("rooms") ?? "1");
  const kids = Number(u.searchParams.get("kids") ?? "0");
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);
  const ok = DATE.test(checkIn) && DATE.test(checkOut) && checkIn > kstToday() && nights >= 1 && nights <= 30 && Number.isInteger(adults) && adults >= 1 && adults <= 9 && rooms === 1 && kids === 0;
  if (!ok || !supabaseOn()) return Response.json({ items: [] }, { headers });
  try {
    const names = HOME_PLACES.map((p) => p.name);
    const aliases = placeAliases(names);
    const inPlaces = `in.(${aliases.map((p) => `"${p}"`).join(",")})`;
    const base = { select: "place,total_krw,recorded_at,updated_at", adults: `eq.${adults}`, nights: `eq.${nights}`, stay_date: `eq.${checkIn}`, place: inPlaces, total_krw: "gt.0", limit: "5000" };
    const [recent, lastWeek] = await Promise.all([
      sb<CityRow[]>(`hotel_price_history?${new URLSearchParams({ ...base, recorded_at: `gte.${day(1)}` })}`),
      sb<CityRow[]>(`hotel_price_history?${new URLSearchParams({ ...base })}&recorded_at=gte.${day(13)}&recorded_at=lte.${day(7)}`),
    ]);
    return Response.json({ items: cityLows(recent ?? [], lastWeek ?? [], names) }, { headers });
  } catch {
    return Response.json({ items: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
