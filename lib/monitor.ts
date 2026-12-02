import { timingSafeEqual } from "node:crypto";

// 점검용 테스트 모드 (2026-12-02 Part 1 A-2). 서버에서만 쓴다.
// Vercel 환경변수 MONITOR_TOKEN(16자 이상)과 요청 머리글 x-triphint-monitor 가 정확히 같을 때만 켜진다 (timingSafeEqual 비교).
// 켜지면: 외부 유료 숙소·항공 조회 0번, 저장된 캐시·기록만 읽고, 없으면 '캐시 없음'(빈 결과)으로 답한다.
// 손님 통계·유료 횟수에는 넣지 않고 site_daily_stats 의 monitor_run 만 +1. 토큰 값은 응답·로그에 남기지 않는다
export const MONITOR_HEADER = "x-triphint-monitor";
export const MONITOR_MIN_LEN = 16;

export function isMonitorReq(req: Request, token = process.env.MONITOR_TOKEN): boolean {
  const want = (token ?? "").trim();
  if (want.length < MONITOR_MIN_LEN) return false;
  const got = req.headers.get(MONITOR_HEADER);
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

// 캐시가 없을 때 테스트 모드 응답 (가짜 가격을 만들지 않는다)
export const MONITOR_EMPTY = { options: [], sources: [], next: null, lowest: null, level: null, typical: null, cacheMiss: true, note: "캐시 없음" } as const;
