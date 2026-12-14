import { sellerRows, type HotelOption, type HotelSource } from "./hotels";
import { sellerDef } from "./hotel-sellers";
import { savingsOf } from "./savings";

// 숙소 가격 기록(hotel_price_history) 한 줄. 화면에는 쓰지 않고, 나중에 '평소 가격'과 견주려고 쌓아 둔다.
// 확인 안 된 값은 지어내지 않는다: 무료 취소는 확인된 경우만 true, 모르면 null
export type PriceRow = {
  property_token: string;
  hotel_name: string;
  place: string | null;
  stay_date: string;
  nights: number;
  adults: number;
  is_weekend: boolean;
  lead_days: number;
  price_kind: "list" | "verified";
  nightly_krw: number;
  total_krw: number | null;
  best_vendor: string | null;
  is_refundable: true | null;
  recorded_at: string;
  // [2026-12-07] 확인가(verified)만: 화면과 같은 메타 (supabase/fix1-2026-12-07.sql 의 새 칸. SQL 실행 전에는 저장 함수가 이 칸을 무시한다)
  second_total_krw?: number | null; // 두 번째로 싼 예약처 총액 (예약처 확인 총액끼리 견줄 수 있을 때만)
  seller_count?: number | null; // 비교한 예약처 수 (화면 예약처 표 줄 수와 같다)
  any_free_cancel?: boolean | null; // 무료 취소라고 온 예약처가 하나라도 있음 (화면 '무료 취소' 표시와 같은 기준)
  checked_at?: string | null; // 이 가격을 외부에서 실제로 받은 시각 (옛 값 덮어쓰기 방지)
};

export type StayCtx = { checkIn: string; checkOut: string; adults: number; childAges: number[] };

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

// 한국 날짜 (YYYY-MM-DD)
export function kstToday(now = Date.now()): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}

const okPrice = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const krw = (n: number | null | undefined) => (okPrice(n) ? Math.round(n) : null);

// 날짜·인원 공통 칸. 아이가 있는 검색이나 이상한 날짜는 기록하지 않는다 (null)
function base(q: StayCtx, now: number) {
  if (q.childAges.length) return null;
  const nights = Math.round((utc(q.checkOut) - utc(q.checkIn)) / DAY);
  if (!(nights >= 1 && nights <= 30)) return null;
  const recorded_at = kstToday(now);
  const dow = new Date(utc(q.checkIn)).getUTCDay();
  return {
    stay_date: q.checkIn,
    nights,
    adults: q.adults,
    is_weekend: dow === 5 || dow === 6,
    lead_days: Math.round((utc(q.checkIn) - utc(recorded_at)) / DAY),
    recorded_at,
  };
}

// 숙소 목록 검색 결과 → 목록 예상가 기록
export function listRows(options: HotelOption[], q: StayCtx & { place: string }, now = Date.now()): PriceRow[] {
  const b = base(q, now);
  if (!b) return [];
  return options.flatMap((h) => {
    const nightly = krw(h.perNight);
    const total = krw(h.total);
    // 2026-12-07 수정 2-9: 목록 예상가(list)는 총액이 없거나 0 이하면 저장하지 않는다 (빈 가격 행이 평균·최저가를 흐리지 않게)
    if (!nightly || !total || !h.token) return [];
    const best = h.priceSource ? h.sources.find((s) => s.name === h.priceSource) : undefined;
    return [{
      property_token: h.token,
      hotel_name: h.name.slice(0, 200),
      place: q.place.slice(0, 100),
      ...b,
      price_kind: "list" as const,
      nightly_krw: nightly,
      total_krw: total,
      best_vendor: h.priceSource,
      is_refundable: best?.freeCancel === true ? true : null,
    }];
  });
}

// 숙소 한 곳의 예약처별 가격 → 화면 예약처 표와 똑같은 1위 1줄.
// [2026-12-07] 화면(components/trip/prices.ts setVerified)과 같은 함수 sellerRows 를 거친다: 허용 예약처 목록 + 예약 링크를 만들 수 있는 곳만,
// 같은 총액 기준(총액이 없으면 1박 × 박 수)으로 줄 세운 첫 줄. 화면에 안 보이는 곳(링크 없는 공식 사이트 등)은 DB 최저가가 되지 않는다
export function verifiedRow(token: string, name: string, sources: HotelSource[], q: StayCtx, now = Date.now(), checkedAt?: number): PriceRow | null {
  const b = base(q, now);
  if (!b || !token) return null;
  const rows = sellerRows(sources, b.nights, name, { q: name, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults });
  const best = rows[0];
  if (!best) return null;
  const save = savingsOf(rows);
  const nightly = okPrice(best.perNight) ? Math.round(best.perNight) : Math.round(best.cost / b.nights);
  return {
    property_token: token,
    hotel_name: name.slice(0, 200),
    place: null,
    ...b,
    price_kind: "verified",
    nightly_krw: nightly,
    // 화면 '확인됨' 금액과 같은 값 (총액이 안 온 곳은 1박 × 박 수로 어림한 값이 화면에 보이므로 그 값)
    total_krw: Math.round(best.cost),
    // 예약처 이름은 표준 이름으로 (공식 사이트는 '호텔 공식 사이트': 다시 읽을 때 같은 예약처로 돌아온다)
    best_vendor: sellerDef(best.key).label,
    is_refundable: best.freeCancel === true ? true : null,
    second_total_krw: save ? Math.round(best.cost + save.amount) : null,
    seller_count: rows.length,
    any_free_cancel: rows.some((r) => r.freeCancel) ? true : null,
    checked_at: new Date(checkedAt ?? now).toISOString(),
  };
}
