// 방문자 수 세기용 (브라우저·서버 공통)
export const VISIT_DAY_KEY = "tb-visit-day-v1"; // 이 브라우저가 마지막으로 센 한국 날짜

export function kstDay(now = Date.now()): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}
