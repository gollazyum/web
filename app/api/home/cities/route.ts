import { HOME_PLACES } from "@/lib/home-places";
import { kstToday } from "@/lib/price-history-rows";
import { sb, supabaseOn } from "@/lib/supabase-server";
import { cityLows, listLow, placeAliases, type CityLow, type CityRow } from "@/lib/home-cities";
import { DATE } from "@/lib/serpapi";
import type { HotelResults } from "@/lib/hotels";
import { POST as hotelsPost } from "@/app/api/hotels/route";

// 홈 '지금 많이 찾는 관심 여행지' 카드의 "N박 총액 ○원부터" (2026-11-30 조건 맞춤 · 같은 목록 읽기).
// 외부 유료 검색 0회:
// 1) 검색 화면과 똑같은 저장 목록(같은 도시·체크인·박 수·인원으로 6~12시간 저장된 검색 결과)을 먼저 읽는다 → 카드 금액·기준 시각이 검색 화면과 같다
// 2) 저장 목록이 없으면 hotel_price_history 에 이미 쌓인 기록 (최근 2일 안 같은 조건 총액 중 가장 낮은 값)
// 홈 검색 칸과 똑같은 체크인(stay_date) · 박 수 · 성인 수 조건의 가격만 쓴다. 다른 날짜의 더 싼 값을 끌어오지 않는다.
// 둘 다 없는 도시는 빼서 카드에 금액을 쓰지 않는다 (지어내지 않는다). 아동·2객실 이상 검색은 기록이 없어 빈 목록.
// 도시 이름은 기록마다 '오사카'(예전 목록 검색) · 'osaka'(새 기록·숙소 한 곳 확인)처럼 달라 한·영 이름을 모두 읽는다 (기존 기록은 고치지 않는다)
// - 지난주: 7~13일 전에 기록된 같은 조건의 가장 낮은 값. 지금이 1% 이상 낮을 때만 pct
export const runtime = "nodejs";
export const maxDuration = 30;

const day = (n: number) => new Date(Date.now() + 9 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

// 검색 화면과 같은 저장 목록만 읽는다 (없으면 null, 유료 호출 0번)
async function savedList(place: string, checkIn: string, checkOut: string, adults: number): Promise<HotelResults | null> {
  try {
    const res = await hotelsPost(
      new Request("https://home.local/api/hotels", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "home-cards", "x-cache-only": "1" },
        body: JSON.stringify({ q: place, checkIn, checkOut, adults }),
      }),
    );
    if (!res.ok) return null;
    return (await res.json()) as HotelResults;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const headers = { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=300" };
  const u = new URL(req.url);
  const checkIn = u.searchParams.get("checkIn") ?? "";
  const checkOut = u.searchParams.get("checkOut") ?? "";
  const adults = Number(u.searchParams.get("adults") ?? "2");
  const rooms = Number(u.searchParams.get("rooms") ?? "1");
  const kids = Number(u.searchParams.get("kids") ?? "0");
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);
  const ok = DATE.test(checkIn) && DATE.test(checkOut) && checkIn > kstToday() && nights >= 1 && nights <= 30 && Number.isInteger(adults) && adults >= 1 && adults <= 9 && rooms === 1 && kids === 0;
  if (!ok) return Response.json({ items: [] }, { headers });
  try {
    const names = HOME_PLACES.map((p) => p.name);
    const lists = await Promise.all(names.map((n) => savedList(n, checkIn, checkOut, adults)));
    let recent: CityRow[] = [];
    let lastWeek: CityRow[] = [];
    if (supabaseOn()) {
      const aliases = placeAliases(names);
      const inPlaces = `in.(${aliases.map((p) => `"${p}"`).join(",")})`;
      const base = { select: "place,total_krw,recorded_at,updated_at", adults: `eq.${adults}`, nights: `eq.${nights}`, stay_date: `eq.${checkIn}`, place: inPlaces, total_krw: "gt.0", price_kind: "eq.list", limit: "5000" };
      const [r, w] = await Promise.all([
        sb<CityRow[]>(`hotel_price_history?${new URLSearchParams({ ...base, recorded_at: `gte.${day(1)}` })}`).catch(() => null),
        sb<CityRow[]>(`hotel_price_history?${new URLSearchParams({ ...base })}&recorded_at=gte.${day(13)}&recorded_at=lte.${day(7)}`).catch(() => null),
      ]);
      recent = r ?? [];
      lastWeek = w ?? [];
    }
    const fromDb = new Map(cityLows(recent, lastWeek, names).map((x) => [x.place, x]));
    const prevWeek = new Map(cityLows(lastWeek, [], names).map((x) => [x.place, x.from]));
    const items: CityLow[] = names.flatMap((place, i) => {
      const low = listLow(lists[i], nights);
      if (low) {
        const prev = prevWeek.get(place);
        const pct = prev && prev > low.from ? Math.round(((prev - low.from) / prev) * 100) : null;
        return [{ place, from: low.from, pct: pct && pct >= 1 ? pct : null, ...(low.at ? { at: new Date(low.at).toISOString() } : {}) }];
      }
      const db = fromDb.get(place);
      return db ? [db] : [];
    });
    return Response.json({ items }, { headers });
  } catch {
    return Response.json({ items: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
