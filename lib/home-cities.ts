import { cityKey, CITY_ALIASES, placeVariants } from "./city-key";

// 홈 도시 카드 "N박 총액 ○원부터" 계산 (app/api/home/cities)
export type CityRow = { place: string | null; total_krw: number | null; recorded_at: string; updated_at?: string | null };
export type CityLow = { place: string; from: number; pct: number | null; at?: string };

// 카드 도시 이름들의 한·영 별칭 (기록의 place 칸은 '오사카'·'osaka'처럼 섞여 있다)
export function placeAliases(names: string[]): string[] {
  const out = new Set<string>();
  for (const n of names) {
    out.add(n);
    const k = cityKey(n);
    if (!k) continue;
    out.add(k);
    for (const a of CITY_ALIASES.find((c) => c.key === k)?.names ?? []) out.add(a);
    for (const a of placeVariants(k)) out.add(a); // '오사카부' · '도쿄도' 같은 예전 기록 이름까지 (2026-12-02 D-12)
  }
  return [...out];
}

// 기록 한 줄이 카드 도시(한글 이름)인지: 도시 키(영어 소문자)로 견준다
const sameCity = (place: string | null, name: string) => !!place && cityKey(place) === cityKey(name);

export function cityLows(recent: CityRow[], lastWeek: CityRow[], places: string[]): CityLow[] {
  const valid = (rows: CityRow[], place: string) => rows.filter((r) => sameCity(r.place, place) && typeof r.total_krw === "number" && r.total_krw > 0);
  const min = (rows: CityRow[], place: string) => {
    const v = valid(rows, place).map((r) => r.total_krw as number);
    return v.length ? Math.min(...v) : null;
  };
  return places.flatMap((place) => {
    const from = min(recent, place);
    if (from === null) return [];
    const prev = min(lastWeek, place);
    const pct = prev && prev > from ? Math.round(((prev - from) / prev) * 100) : null;
    // 확인 시각: 그 최저 총액을 받은 시각 (시각이 있으면 updated_at, 없으면 기록한 날). 같은 금액이 여러 번이면 가장 최근
    const at = valid(recent, place)
      .filter((r) => r.total_krw === from)
      .map((r) => r.updated_at || r.recorded_at)
      .sort()
      .pop();
    return [{ place, from, pct: pct && pct >= 1 ? pct : null, ...(at ? { at } : {}) }];
  });
}

// 검색 화면과 같은 저장 목록의 가장 낮은 예상 총액과 그 목록을 받은 시각 (총액이 없으면 1박 × 박 수, 0·빈 값은 뺀다)
export function listLow(list: { options?: { total: number | null; perNight: number | null }[]; at?: number } | null, nights: number): { from: number; at?: number } | null {
  const vals = (list?.options ?? []).map((h) => (h.total && h.total > 0 ? h.total : h.perNight && h.perNight > 0 ? h.perNight * nights : 0)).filter((v) => v > 0);
  if (!vals.length) return null;
  return { from: Math.round(Math.min(...vals)), ...(list?.at ? { at: list.at } : {}) };
}
