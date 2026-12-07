-- TripHint 수정 2/4 (2026-12-07): 유료 호출 출처 기록 · 크론 상태 칸 · 함수 search_path 고정.
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 통째로 붙여 넣고 [Run] 한 번. 여러 번 실행해도 안전하다.
-- 이미 쌓인 행은 고치거나 지우지 않는다 (새 표 · 칸 더하기 · 함수 설정만). 다른 RLS·pg_net 경고는 건드리지 않는다.
-- 이 SQL 을 실행하기 전에도 사이트는 돈다 (표·칸이 없으면 코드가 기록만 건너뛴다).

-- 1) 외부 유료 검색 호출 한 번 = 한 줄 (lib/paid-log.ts). 검색어·IP·기기 정보는 넣지 않는다
CREATE TABLE IF NOT EXISTS paid_call_log (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  day DATE NOT NULL,                 -- 한국 날짜
  caller_type TEXT NOT NULL,         -- user_search | user_refresh | ai_chat | cron | monitor
  target TEXT NOT NULL,              -- hotel_list | hotel_verified | flight | shopping
  engine TEXT,
  status TEXT NOT NULL,              -- success | empty | error | summary('다시 확인' 여러 곳 요약 줄)
  saved_rows INT,                    -- 이 호출로 실제 저장한 가격 기록 행 수 (모르면 NULL: 배치는 cron_run_log 에 따로)
  error TEXT,                        -- 실패 종류 (quota · upstream · rate_limited …). 원문은 넣지 않는다
  cond TEXT,                         -- 같은 조건 묶음용 짧은 해시 (같은 조건 반복 호출 찾기 · 10분 실패 가드)
  ms INT,
  requested INT,                     -- summary 줄: 요청한 곳 수
  failed INT                         -- summary 줄: 실패한 곳 수
);
CREATE INDEX IF NOT EXISTS idx_paid_call_log_cond_at ON paid_call_log (cond, at DESC);
CREATE INDEX IF NOT EXISTS idx_paid_call_log_day ON paid_call_log (day, caller_type);
ALTER TABLE paid_call_log ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT ON paid_call_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE paid_call_log_id_seq TO service_role;

-- 2) 크론 실행 기록에 바로 알아볼 상태 칸 (ok | idle | warning_zero_rows | error), 대상 도시 수, 에러 메시지
ALTER TABLE cron_run_log ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE cron_run_log ADD COLUMN IF NOT EXISTS target_cities INT;
ALTER TABLE cron_run_log ADD COLUMN IF NOT EXISTS error_msg TEXT;

-- 3) 보안 경고(function_search_path_mutable) 두 함수만: search_path 고정. 함수가 없으면 건너뛴다
DO $$
BEGIN
  IF to_regprocedure('public.increment_referral(text, text, date)') IS NOT NULL THEN
    ALTER FUNCTION public.increment_referral(TEXT, TEXT, DATE) SET search_path = public, pg_temp;
  END IF;
  IF to_regprocedure('public.increment_site_stat(date, text, integer)') IS NOT NULL THEN
    ALTER FUNCTION public.increment_site_stat(DATE, TEXT, INT) SET search_path = public, pg_temp;
  END IF;
END $$;

-- 확인용 (실행 후 결과 칸에 보인다)
-- ① 두 함수의 search_path (둘 다 search_path=public, pg_temp 가 보이면 끝)
SELECT p.proname, p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname IN ('increment_referral', 'increment_site_stat');
