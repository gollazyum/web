-- 관리자 통계(/admin)용 날짜별 숫자 집계. Supabase SQL Editor에 이 내용을 그대로 붙여 넣고 실행한다. 여러 번 실행해도 안전하다.
-- 사람을 저장하지 않고 '날짜별·항목별 숫자'만 쌓는다. IP·기기 번호·이메일·검색어는 저장하지 않는다.
-- 실행 전에도 사이트는 지금처럼 돈다 (숫자만 쌓이지 않는다). 서버만 SUPABASE_SERVICE_ROLE_KEY로 쓴다 (RLS 켜고 공개 정책 없음).

CREATE TABLE IF NOT EXISTS site_daily_stats (
  day DATE NOT NULL,          -- 한국 날짜
  metric TEXT NOT NULL,       -- visit, visit_new, search_stay, search_stay_new, ai_chat 등
  n INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric)
);
ALTER TABLE site_daily_stats ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION increment_site_stat(p_day DATE, p_metric TEXT, p_delta INT DEFAULT 1)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO site_daily_stats (day, metric, n) VALUES (p_day, p_metric, p_delta)
  ON CONFLICT (day, metric) DO UPDATE SET n = site_daily_stats.n + p_delta;
$$;

REVOKE EXECUTE ON FUNCTION increment_site_stat(DATE, TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON site_daily_stats TO service_role;
GRANT EXECUTE ON FUNCTION increment_site_stat(DATE, TEXT, INT) TO service_role;
