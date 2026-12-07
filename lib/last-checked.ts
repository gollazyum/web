// 숙소별 '마지막 확인가' 고르기 (app/api/hotels/last-checked). 서버 가격 기록(hotel_price_history)의 verified 줄만 쓴다.
// 같은 숙소 token · 체크인(stay_date) · 박 수 · 성인 수로만 맞춘다 (도시 이름 글자로 거르지 않는다).
// 확인 시각은 그 금액을 받은 시각(checked_at, 없으면 updated_at). 같은 숙소가 여러 줄이면 가장 최근 시각의 줄 하나
// [2026-12-07] 처음 조회 직후 화면과 같게: 예약처 이름·무료 취소·두 번째로 싼 곳과의 차액·예약처 수도 같이 돌려준다 (새 칸이 없던 옛 줄은 비어 있다)
export type LastRow = {
  property_token: string;
  total_krw: number | null;
  nightly_krw: number | null;
  best_vendor: string | null;
  updated_at: string;
  checked_at?: string | null;
  second_total_krw?: number | null;
  seller_count?: number | null;
  any_free_cancel?: boolean | null;
  is_refundable?: boolean | null;
};
export type LastChecked = { token: string; total: number; vendor: string | null; at: number; save?: number; fc?: boolean; count?: number };

// 두 번째로 싼 곳과의 차액이 이 값보다 작으면 보여 주지 않는다 (lib/savings.ts MIN_SAVE 와 같다)
const MIN_SAVE = 1000;

export function pickLast(rows: LastRow[], nights: number): LastChecked[] {
  const best = new Map<string, LastChecked>();
  for (const r of rows) {
    const at = Date.parse(r.checked_at || r.updated_at);
    // 총액이 비어 있으면(null·0) 금액을 지어내지 않고 건너뛴다
    const total = typeof r.total_krw === "number" && r.total_krw > 0 ? r.total_krw : null;
    if (!r.property_token || total === null || !Number.isFinite(at) || nights < 1) continue;
    const old = best.get(r.property_token);
    if (old && at <= old.at) continue;
    const save = typeof r.second_total_krw === "number" && r.second_total_krw - total >= MIN_SAVE ? r.second_total_krw - total : undefined;
    const fc = r.any_free_cancel === true || r.is_refundable === true;
    const count = typeof r.seller_count === "number" && r.seller_count > 0 ? r.seller_count : undefined;
    best.set(r.property_token, { token: r.property_token, total, vendor: r.best_vendor ?? null, at, ...(save ? { save } : {}), ...(fc ? { fc: true } : {}), ...(count ? { count } : {}) });
  }
  return [...best.values()];
}
