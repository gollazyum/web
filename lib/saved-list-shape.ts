import type { HotelOption } from "./hotels";

// 저장된 목록 예상가 → 화면 목록 모양 (lib/saved-list.ts). 계산만 둔다 (테스트용으로 따로 뺐다)
export type SavedListRow = { property_token: string; hotel_name: string; nightly_krw: number; total_krw: number | null; best_vendor: string | null; recorded_at: string; updated_at: string };
export type SavedMasterRow = { property_token: string; name: string; lat: number; lng: number; star_rating: number | null; rating: number | null; reviews_count: number | null; thumbnail_url: string | null };

// 가장 최근에 기록된 날(recorded_at)의 줄만, 숙소마다 한 줄. 금액이 없는 줄은 뺀다. 예상가 순서(낮은 순)로 둔다
export function savedOptions(rows: SavedListRow[], master: SavedMasterRow[], nights: number): { options: HotelOption[]; at?: number } {
  const ok = rows.filter((r) => r.property_token && r.nightly_krw > 0);
  if (!ok.length) return { options: [] };
  const lastDay = ok.map((r) => r.recorded_at).sort().pop()!;
  const info = new Map(master.map((m) => [m.property_token, m]));
  const seen = new Set<string>();
  const day = ok.filter((r) => r.recorded_at === lastDay && !seen.has(r.property_token) && !!seen.add(r.property_token));
  const cost = (r: SavedListRow) => (r.total_krw && r.total_krw > 0 ? r.total_krw : r.nightly_krw * nights);
  const options: HotelOption[] = day
    .sort((a, b) => cost(a) - cost(b))
    .map((r) => {
      const m = info.get(r.property_token);
      return {
        token: r.property_token,
        name: m?.name || r.hotel_name,
        image: m?.thumbnail_url ?? "",
        images: m?.thumbnail_url ? [m.thumbnail_url] : [],
        kind: "",
        amenities: [],
        deal: "",
        gps: m && Number.isFinite(m.lat) && Number.isFinite(m.lng) ? [m.lat, m.lng] : null,
        stars: m?.star_rating ?? null,
        rating: m?.rating ?? null,
        reviews: m?.reviews_count ?? null,
        perNight: r.nightly_krw,
        total: r.total_krw && r.total_krw > 0 ? r.total_krw : null,
        priceSource: null, // 저장된 예상가는 어느 예약처 값인지 단정하지 않는다
        sources: [],
      };
    });
  const times = day.map((r) => Date.parse(r.updated_at)).filter(Number.isFinite);
  return { options, ...(times.length ? { at: Math.max(...times) } : {}) };
}
