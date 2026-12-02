-- TripHint Part 1 (2026-12-02): 유료 조회 출처별 집계 · 숙소 3시간 재사용 · 항공 캐시 · 배치 기록 · 함수 보안 경고 2건.
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 통째로 붙여 넣고 [Run] 한 번. 여러 번 실행해도 안전하다.
-- 이미 쌓인 행은 고치거나 지우지 않는다: 새 표 만들기, 기존 표에 칸 더하기(ADD COLUMN IF NOT EXISTS), 함수 설정만 한다.
-- 새 표는 모두 RLS 를 켜고 공개 정책이 없다 → 서버(SUPABASE_SERVICE_ROLE_KEY)만 읽고 쓴다.
-- 이 SQL 을 실행하기 전에도 사이트는 지금처럼 돈다 (새 기능만 조용히 쉬고, 홈 정기 갱신만 멈춘다).

-- 1) 유료 호출 출처별 칸 (기존 paid_check_count 는 그대로 전체 횟수)
ALTER TABLE daily_api_usage ADD COLUMN IF NOT EXISTS batch_paid INT NOT NULL DEFAULT 0;    -- 자동 작업: 가격 지킴이 크론·홈 정기 갱신
ALTER TABLE daily_api_usage ADD COLUMN IF NOT EXISTS guest_paid INT NOT NULL DEFAULT 0;    -- 손님 검색
ALTER TABLE daily_api_usage ADD COLUMN IF NOT EXISTS refresh_paid INT NOT NULL DEFAULT 0;  -- 손님이 누른 '다시 확인하기'

CREATE OR REPLACE FUNCTION increment_daily_api_usage_src(target_date DATE, src TEXT, delta INT DEFAULT 1)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  new_count INT;
  b INT := CASE WHEN src = 'batch' THEN delta ELSE 0 END;
  g INT := CASE WHEN src = 'guest' THEN delta ELSE 0 END;
  r INT := CASE WHEN src = 'manual_refresh' THEN delta ELSE 0 END;
BEGIN
  INSERT INTO daily_api_usage (usage_date, paid_check_count, batch_paid, guest_paid, refresh_paid, updated_at)
  VALUES (target_date, delta, b, g, r, now())
  ON CONFLICT (usage_date)
  DO UPDATE SET paid_check_count = daily_api_usage.paid_check_count + delta,
                batch_paid = daily_api_usage.batch_paid + b,
                guest_paid = daily_api_usage.guest_paid + g,
                refresh_paid = daily_api_usage.refresh_paid + r,
                updated_at = now()
  RETURNING paid_check_count INTO new_count;
  RETURN new_count;
END;
$$;
REVOKE EXECUTE ON FUNCTION increment_daily_api_usage_src(DATE, TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_daily_api_usage_src(DATE, TEXT, INT) TO service_role;

-- 2) 숙소 검색 저장분 (같은 조건 3시간 재사용) / 3) 항공 검색 저장분 (6시간 재사용)
--    cache_key = 검색 조건을 정규화한 해시 (lib/search-cache.ts cacheKey). data = 화면에 보낸 결과 그대로
CREATE TABLE IF NOT EXISTS stay_search_cache (
  cache_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,              -- list(목록) · price(숙소 한 곳 예약처 가격)
  source TEXT NOT NULL,            -- batch · guest · manual_refresh (이 값을 받아 온 유료 호출의 출처)
  data JSONB NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stay_search_cache_checked ON stay_search_cache (checked_at);
ALTER TABLE stay_search_cache ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS flight_search_cache (
  cache_key TEXT PRIMARY KEY,      -- 출발·도착·편도/왕복·가는 날·오는 날·인원·좌석 등급을 정규화한 해시
  kind TEXT NOT NULL,              -- search(검색) · return(왕복 오는 편)
  source TEXT NOT NULL,
  data JSONB NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_flight_search_cache_checked ON flight_search_cache (checked_at);
ALTER TABLE flight_search_cache ENABLE ROW LEVEL SECURITY;

-- 4) 홈 정기 갱신 기록: 도시 × 관찰 날짜는 하루 1번, 같은 도시는 1시간에 1번만 (lib/home-batch.ts)
CREATE TABLE IF NOT EXISTS batch_run_log (
  id BIGSERIAL PRIMARY KEY,
  city_key TEXT NOT NULL,
  check_in DATE NOT NULL,
  nights INT NOT NULL,
  adults INT NOT NULL,
  run_day DATE NOT NULL,           -- 한국 날짜
  paid_calls INT NOT NULL DEFAULT 0,
  run_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_batch_run_log_run_at ON batch_run_log (run_at DESC);
ALTER TABLE batch_run_log ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON stay_search_cache, flight_search_cache, batch_run_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE batch_run_log_id_seq TO service_role;

-- 5) Supabase 보안 경고(Function Search Path Mutable) 2건: 두 함수에 search_path 만 고정한다 (함수 내용은 그대로)
ALTER FUNCTION public.increment_referral(TEXT, TEXT, DATE) SET search_path = public, pg_temp;
ALTER FUNCTION public.increment_site_stat(DATE, TEXT, INT) SET search_path = public, pg_temp;

-- 참고: site_daily_stats 는 (날짜, 항목, 숫자) 세로형 표라 새 칸이 필요 없다.
-- monitor_run · guest_paid · refresh_paid · auto_paid · human_search_* · auto_search · ai_tokens_cached_in 은 새 '항목' 이름으로 쌓인다.

-- 확인용 (실행 후 결과 칸에 보인다)
SELECT usage_date, paid_check_count, batch_paid, guest_paid, refresh_paid FROM daily_api_usage ORDER BY usage_date DESC LIMIT 3;
