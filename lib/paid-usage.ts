// 외부 유료 가격 조회 횟수 (Supabase daily_api_usage.paid_check_count, 한국 날짜 기준). 서버에서만 쓴다.
// - 외부 검색 API를 실제로 부를 때만 1번에 +1 한다 (lib/serpapi.ts의 call). 저장된 응답(캐시)을 다시 쓰면 세지 않는다
// - 사용자 검색·숙소 가격 조회·가격 지킴이 크론·'지금 다시 확인' 모두 같은 값에 쌓인다
// - 세기에 실패해도 검색은 그대로 진행한다 (로그만 남긴다)
// Supabase 환경변수가 없으면 아무것도 하지 않는다 (테스트·미리보기 환경)

const supabaseEnv = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

// 한국 날짜 (YYYY-MM-DD)
export function usageDate(now = Date.now()): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}

// 하루 유료 가격 조회 상한 (가격 지킴이 크론·홈 배치·'지금 다시 확인'이 이 값을 넘으면 멈춘다. 손님 검색은 막지 않는다). 환경변수 PAID_CHECK_DAILY_CAP으로 바꿀 수 있다
export const DEFAULT_DAILY_CAP = 300;
export function dailyCap(): number {
  const n = Number(process.env.PAID_CHECK_DAILY_CAP);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_CAP;
}

// 유료 호출 출처 (2026-12-02): 자동 작업(batch: 가격 지킴이 크론·홈 정기 갱신) · 손님 검색(guest) · 손님이 누른 '다시 확인하기'(manual_refresh).
// 점검용 테스트 모드(monitor)는 유료 호출을 하지 않아 여기 오지 않는다. 하루 상한은 batch 에만 쓴다 (손님 검색은 막지 않는다)
export type PaidSource = "batch" | "guest" | "manual_refresh";
const SITE_METRIC = { batch: "auto_paid", guest: "guest_paid", manual_refresh: "refresh_paid" } as const;

// 유료 호출 1번 기록. 올린 뒤의 오늘 횟수(전체)를 돌려준다 (못 세면 null). 절대 던지지 않는다.
// daily_api_usage: paid_check_count(전체, 예전과 같음) + 출처별 칸(batch_paid·guest_paid·refresh_paid, supabase/part1-2026-12-02.sql).
// 출처별 함수가 아직 없으면(SQL 실행 전) 예전 함수로 전체 횟수만 올린다
export async function countPaidCall(engine: string, source: PaidSource = "guest"): Promise<number | null> {
  if (!supabaseEnv()) return null;
  try {
    const { countStat } = await import("./site-stats");
    countStat(SITE_METRIC[source]);
  } catch {
    // 통계 실패는 무시
  }
  try {
    const { rpc } = await import("./supabase-server");
    let n: unknown;
    try {
      n = await rpc<number>("increment_daily_api_usage_src", { target_date: usageDate(), src: source, delta: 1 });
    } catch (e) {
      if (!(e instanceof Error) || !/db 404/.test(e.message)) throw e;
      n = await rpc<number>("increment_daily_api_usage", { target_date: usageDate(), delta: 1 });
    }
    return typeof n === "number" ? n : null;
  } catch (e) {
    console.error("[paid-usage] count", engine, e instanceof Error ? e.message : e);
    return null;
  }
}

// 오늘 지금까지의 유료 호출 횟수. 못 읽으면 던진다 (상한 검사에서 모르는 채로 유료 호출하지 않게)
export async function paidCountToday(): Promise<number> {
  const { sb } = await import("./supabase-server");
  const rows = await sb<{ paid_check_count: number }[]>(`daily_api_usage?usage_date=eq.${usageDate()}&select=paid_check_count&limit=1`);
  return rows?.[0]?.paid_check_count ?? 0;
}
