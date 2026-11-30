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
  "ai_tokens_in", // AI에 보낸 글자 양(토큰) — 비용 계산용
  "ai_tokens_out", // AI가 쓴 글자 양(토큰)
  "ai_fail", // AI 답을 못 받음 (오류·시간 초과·거절)
  "search_fail", // 가격 조회 실패 (외부 오류)
  "search_quota", // 가격 조회 한도 초과
  "cron_run", // 가격 지킴이 자동 확인이 돈 횟수 (15분마다)
  "cron_error", // 자동 확인이 중간에 멈춤
  "out_stay", // 숙소 '예약처에서 보기' 클릭
  "out_flight", // 항공 '예약하러 가기' 클릭
  "batch_paid", // 홈 관심 여행지 정기 갱신이 쓴 유료 호출 수 (lib/home-batch.ts, 배치 하루 한도용)
] as const;
export type StatMetric = (typeof STAT_METRICS)[number];

const on = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

// 숙소 검색 도시 (city_ + 도시 키). 도시 이름만 세고 누가 찾았는지는 남기지 않는다
const CITY_METRIC = /^city_[a-z0-9-]{1,40}$/;
export type CityMetric = `city_${string}`;

async function bump(metric: StatMetric | CityMetric, delta: number): Promise<void> {
  try {
    const { rpc } = await import("./supabase-server");
    await rpc("increment_site_stat", { p_day: usageDate(), p_metric: metric, p_delta: delta });
  } catch (e) {
    console.error("[site-stats]", metric, e instanceof Error ? e.message : e);
  }
}

// 응답을 보낸 뒤에 센다 (기다리는 시간이 늘지 않게). 요청 밖(테스트 등)이면 그냥 보낸다. 절대 던지지 않는다
export function countStat(metric: StatMetric | CityMetric, delta = 1): void {
  if (!on() || !(STAT_METRICS.includes(metric as StatMetric) || CITY_METRIC.test(metric)) || !Number.isFinite(delta) || delta <= 0) return;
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

// 숙소 검색 1번의 도시 (cityKey 결과). 키 모양이 아니면 세지 않는다
export function countCity(key: string): void {
  const m = `city_${key}`;
  if (CITY_METRIC.test(m)) countStat(m as CityMetric);
}

// AI 사용량(토큰) 기록. usage가 없으면 아무것도 하지 않는다
export function countTokens(usage: { input_tokens?: number | null; output_tokens?: number | null } | null | undefined): void {
  if (!usage) return;
  if (usage.input_tokens) countStat("ai_tokens_in", usage.input_tokens);
  if (usage.output_tokens) countStat("ai_tokens_out", usage.output_tokens);
}
