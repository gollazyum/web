// 숙소별 '마지막 확인가' 고르기 (app/api/hotels/last-checked). 서버 가격 기록(hotel_price_history)의 verified 줄만 쓴다.
// 같은 숙소 token · 체크인(stay_date) · 박 수 · 성인 수로만 맞춘다 (도시 이름 글자로 거르지 않는다).
// 확인 시각은 그 금액을 받은 시각(updated_at). 같은 숙소가 여러 줄이면 가장 최근 시각의 줄 하나
export type LastRow = { property_token: string; total_krw: number | null; nightly_krw: number | null; best_vendor: string | null; updated_at: string };
export type LastChecked = { token: string; total: number; vendor: string | null; at: number };

export function pickLast(rows: LastRow[], nights: number): LastChecked[] {
  const best = new Map<string, LastChecked>();
  for (const r of rows) {
    const at = Date.parse(r.updated_at);
    // 총액이 비어 있으면(null·0) 금액을 지어내지 않고 건너뛴다
    const total = typeof r.total_krw === "number" && r.total_krw > 0 ? r.total_krw : null;
    if (!r.property_token || total === null || !Number.isFinite(at) || nights < 1) continue;
    const old = best.get(r.property_token);
    if (!old || at > old.at) best.set(r.property_token, { token: r.property_token, total, vendor: r.best_vendor ?? null, at });
  }
  return [...best.values()];
}
