import "server-only";
import type { PriceRow } from "./price-history-rows";
import { knownCityKey } from "./city-key";
import { rpc, sb, supabaseOn } from "./supabase-server";

// 숙소 가격 기록을 Supabase(hotel_price_history)에 저장한다. 서버에서만 쓴다.
// 환경변수가 없거나 저장에 실패해도 검색 응답에는 아무 영향이 없다 (조용히 건너뛴다).
// 테이블과 저장 함수는 supabase/price-history.sql

export const priceHistoryOn = supabaseOn;

// 2026-12-02 D-12: 새로 저장하는 place 는 아는 도시의 영어 소문자 슬러그 하나('osaka')만. 호텔 이름·모르는 글자는 넣지 않는다.
// 비거나 모르는 줄(숙소 한 곳 가격 확인 등)은 hotels_master.city_key 가 아는 도시일 때만 그 값으로 채운다. 그래도 모르면 비운다 (지어내지 않는다)
export async function fillPlaces(input: PriceRow[]): Promise<PriceRow[]> {
  const rows = input.map((r) => ({ ...r, place: knownCityKey(r.place) || null }));
  const empty = [...new Set(rows.filter((r) => !r.place).map((r) => r.property_token))];
  if (!empty.length) return rows;
  try {
    const found = await sb<{ property_token: string; city_key: string }[]>(
      `hotels_master?property_token=in.(${empty.map((t) => encodeURIComponent(`"${t.replace(/"/g, "")}"`)).join(",")})&select=property_token,city_key`,
    );
    const city = new Map((found ?? []).map((m) => [m.property_token, knownCityKey(m.city_key)]));
    return rows.map((r) => (r.place?.trim() ? r : { ...r, place: city.get(r.property_token) || null }));
  } catch (e) {
    console.error("[price-history] place", e instanceof Error ? e.message : e);
    return rows;
  }
}

// 저장에 성공하면 보낸 줄 수, 실패·꺼짐이면 0 (크론 기록에 실제 저장 행 수로 남긴다)
// 2026-12-07 수정 2-9: 어느 길로 오든 총액(total_krw)이 NULL·0 이하인 목록 예상가(list) 줄은 새로 넣지 않는다 (기존 행은 그대로, 읽을 때 total_krw > 0 으로 뺀다)
export const okListRow = (r: PriceRow) => r.price_kind !== "list" || (typeof r.total_krw === "number" && Number.isFinite(r.total_krw) && r.total_krw > 0);

export async function recordPrices(input: PriceRow[]): Promise<number> {
  const rows = input.filter(okListRow);
  if (rows.length < input.length) console.info("[price-history] skip empty list rows", input.length - rows.length);
  if (!supabaseOn() || !rows.length) return 0;
  try {
    await rpc("record_hotel_prices", { rows: await fillPlaces(rows) });
    return rows.length;
  } catch (e) {
    console.error("[price-history] save", e instanceof Error ? e.message : e);
    return 0;
  }
}
