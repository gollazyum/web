// 확인가·예상가 구분은 숫자 앞 작은 꼬리표로만 한다 (숫자는 둘 다 같은 크기·굵게·먹색, 2026-11-30)
// 확인됨: 먹색 바탕 흰 글씨 / 예상: 흰 바탕 회색 점선 테두리
export function PriceTag({ est }: { est?: boolean }) {
  return <em className={`tb-ptag ${est ? "est" : "ok"}`}>{est ? "예상" : "✓ 확인됨"}</em>;
}
