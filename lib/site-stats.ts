// 관리자 통계(/admin)용 날짜별 숫자 (Supabase site_daily_stats, 한국 날짜). 서버에서만 쓴다.
// 사람을 저장하지 않고 '오늘 이 항목 +1'만 한다. IP·기기 번호·검색어·대화 내용은 넘기지 않는다.
// 세기에 실패해도 화면 응답은 그대로 나간다. Supabase 환경변수가 없으면 아무것도 하지 않는다 (테스트·미리보기)
import { after } from "next/server";
import { usageDate } from "./paid-usage";

// 쌓는 항목. 여기 없는 이름은 세지 않는다
export const STAT_METRICS = [
  "visit", // 오늘 들어온 브라우저 (같은 브라우저는 하루 1번)
  "visit_new", // 그중 처음 온 브라우저
  "search_stay", // 숙소 목록 검색 (더 보기 포함)
  "search_stay_new", // 그중 저장된 결과가 없어 새로 조회한 것
  "search_flight",
  "search_flight_new",
  "search_price", // 숙소 한 곳 예약처별 가격 보기
  "search_price_new",
  "ai_chat", // AI 대화
  "ai_helper", // 숙소·항공 도우미, 비교함 결론
  "ai_trip", // 탐색 탭 AI (문장 → 조건, 추천 3곳, 체크포인트, 숙소 질문)
  "ai_booking", // 예약 확인서 읽기
] as const;
export type StatMetric = (typeof STAT_METRICS)[number];

const on = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

async function bump(metric: StatMetric, delta: number): Promise<void> {
  try {
    const { rpc } = await import("./supabase-server");
    await rpc("increment_site_stat", { p_day: usageDate(), p_metric: metric, p_delta: delta });
  } catch (e) {
    console.error("[site-stats]", metric, e instanceof Error ? e.message : e);
  }
}

// 응답을 보낸 뒤에 센다 (기다리는 시간이 늘지 않게). 요청 밖(테스트 등)이면 그냥 보낸다. 절대 던지지 않는다
export function countStat(metric: StatMetric, delta = 1): void {
  if (!on() || !STAT_METRICS.includes(metric)) return;
  const job = () => bump(metric, delta);
  try {
    after(job);
  } catch {
    void job();
  }
}

// 검색 조건으로 어느 항목인지 (숙소 목록 / 숙소 한 곳 가격 / 항공). 모르는 검색(쇼핑 등)은 null
export function searchMetric(params: Record<string, string>): "search_stay" | "search_flight" | "search_price" | null {
  if (params.engine === "google_flights") return "search_flight";
  if (params.engine === "google_hotels") return params.property_token ? "search_price" : "search_stay";
  return null;
}
