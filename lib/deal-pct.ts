// '평소보다 N%↓' 배지 비율 (2026-12-07). 검색 결과에 같이 온 문구('평소보다 34% 저렴')는 목록 예상가 기준이라,
// 화면 금액이 예약처 확인가로 바뀌면 그 비율이 맞지 않는다 (예: 두 금액 모두 34%↓).
// 문구의 비율과 목록 예상 총액으로 '평소 총액'을 거꾸로 구하고, 지금 화면에 보이는 확정 금액으로 비율을 다시 낸다.
// 화면 금액이 평소보다 낮지 않으면(1% 미만) 배지를 보여 주지 않는다 (null)
export const DEAL_TEXT = /(?:평소보다|가격 대비) (\d+)% 저렴/;

export function dealPctFor(deal: string, listTotal: number | null | undefined, shown: number | null | undefined): number | null {
  const pct = Number(deal.match(DEAL_TEXT)?.[1]);
  if (!(pct > 0 && pct < 100)) return null;
  // 목록 예상가를 모르거나 화면 금액이 없으면 받은 문구 그대로
  if (!(listTotal && listTotal > 0) || !(shown && shown > 0)) return pct;
  const usual = listTotal / (1 - pct / 100);
  const now = Math.round((1 - shown / usual) * 100);
  return now >= 1 ? now : null;
}
