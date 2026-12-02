import "server-only";
import type { HotelOption, HotelResults } from "./hotels";
import { placeAliases } from "./home-cities";
import { placeForRecord } from "./city-key";
import { sb, supabaseOn } from "./supabase-server";
import { savedOptions, type SavedListRow, type SavedMasterRow } from "./saved-list-shape";

// 손님 검색이 외부 검색 오류·사용량 소진으로 막혔을 때만 쓰는 대체 목록 (2026-11-30).
// 이미 쌓인 가격 기록(hotel_price_history의 목록 예상가)과 숙소 기본 정보(hotels_master)만 읽는다 (유료 호출 0번).
// 같은 도시 · 체크인 · 박 수 · 성인 수가 맞는 기록만 쓰고, 가장 최근에 기록된 날의 목록 하나만 보여 준다 (다른 날짜 값을 섞지 않는다).
// 기록이 없으면 null → 화면은 원래 오류 안내(다시 시도·예약처 바로가기)를 보여 준다
export async function savedList(q: { q: string; checkIn: string; checkOut: string; adults: number; childAges: number[] }): Promise<HotelResults | null> {
  if (!supabaseOn() || q.childAges.length) return null;
  const nights = Math.round((Date.parse(`${q.checkOut}T00:00:00Z`) - Date.parse(`${q.checkIn}T00:00:00Z`)) / 86_400_000);
  if (!(nights >= 1 && nights <= 30)) return null;
  try {
    const places = [...new Set([q.q.trim(), ...placeAliases([placeForRecord(q.q)])])].filter(Boolean);
    const qs = new URLSearchParams({
      select: "property_token,hotel_name,nightly_krw,total_krw,best_vendor,recorded_at,updated_at",
      price_kind: "eq.list",
      stay_date: `eq.${q.checkIn}`,
      nights: `eq.${nights}`,
      adults: `eq.${q.adults}`,
      total_krw: "gt.0", // 빈 가격 행(목록 예상가 0·NULL)은 빼고 (2026-12-02 D-12)
      place: `in.(${places.map((p) => `"${p.replace(/"/g, "")}"`).join(",")})`,
      order: "updated_at.desc",
      limit: "300",
    });
    const rows = (await sb<SavedListRow[]>(`hotel_price_history?${qs}`)) ?? [];
    if (!rows.length) return null;
    const tokens = [...new Set(rows.map((r) => r.property_token))].slice(0, 100);
    const master =
      (await sb<SavedMasterRow[]>(
        `hotels_master?select=property_token,name,lat,lng,star_rating,rating,reviews_count,thumbnail_url&property_token=in.(${tokens.map((t) => encodeURIComponent(`"${t.replace(/"/g, "")}"`)).join(",")})`,
      ).catch(() => null)) ?? [];
    const out = savedOptions(rows, master, nights);
    if (!out.options.length) return null;
    return { options: out.options as HotelOption[], next: null, at: out.at, saved: true };
  } catch (e) {
    console.error("[saved-list]", e instanceof Error ? e.message : e);
    return null;
  }
}
