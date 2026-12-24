// 도우미 첫 화면 예시 문장. 달 이름을 고정해 두면 그 달이 지나면 지난 날짜 예시가 되므로, 한국 시간 기준 다음 달로 채운다.
export function nextMonthKst(now: Date = new Date()): number {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  return ((kst.getUTCMonth() + 1) % 12) + 1;
}

export function chatExamples(now: Date = new Date()): string[] {
  return [`${nextMonthKst(now)}월 오사카 2박, 30만 원 안에서 역 가까운 곳`, "후쿠오카 2박, 무료 취소 되는 곳 중 낮은 순", "인천에서 다낭 왕복, 직항 중 총액 낮은 편"];
}
