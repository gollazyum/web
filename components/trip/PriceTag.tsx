// 가격 상태 꼬리표 3단 (2026-12-07 수정 4/4). 숫자는 셋 다 같은 크기·굵게·먹색이고, 구분은 숫자 앞 작은 꼬리표로만 한다.
// - 예약처 확인: 예약처에서 확인한 가격이 갱신 주기(12시간) 안 → 먹색 바탕 흰 글씨 (진한 강조). 12시간 안이라 "방금"이라고 쓰지 않는다 (확인 시각은 카드에 따로)
// - 지난 확인: 확인한 기록은 있지만 갱신 주기가 지난 가격 → 흰 바탕 먹색 실선 (확인 시점은 옆에 같이 쓴다)
// - 확인 전: 확인 기록 없이 목록 예상가만 → 흰 바탕 회색 점선
// est: 확인된 지금 값이 아님, past: 그중 지난 확인 기록이 있음
export type PriceState = "fresh" | "past" | "pre";
export const PRICE_STATE_LABEL: Record<PriceState, string> = { fresh: "예약처 확인", past: "지난 확인", pre: "확인 전" };

export function priceStateOf(est?: boolean, past?: boolean): PriceState {
  return !est ? "fresh" : past ? "past" : "pre";
}

export function PriceTag({ est, past }: { est?: boolean; past?: boolean }) {
  const s = priceStateOf(est, past);
  return <em className={`tb-ptag ${s === "fresh" ? "ok" : s === "past" ? "past" : "est"}`}>{PRICE_STATE_LABEL[s]}</em>;
}
