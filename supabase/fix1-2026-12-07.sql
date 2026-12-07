-- TripHint 수정 1/4 (2026-12-07): 숙소 확인가 메타 칸 · 옛 값 덮어쓰기 방지 · 크론 실제 결과 기록.
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 통째로 붙여 넣고 [Run] 한 번. 여러 번 실행해도 안전하다.
-- 이미 쌓인 행은 고치거나 지우지 않는다: 기존 표에 칸 더하기(ADD COLUMN IF NOT EXISTS), 새 표, 함수 설정만 한다.
-- 이 SQL 을 실행하기 전에도 사이트는 돈다 (새 칸·새 표가 없으면 코드가 예전 방식으로 건너뛴다).

-- 1) 숙소 확인가(verified) 줄에 화면과 같은 메타를 같이 남긴다 (DB 값을 다시 읽어도 예약처·무료 취소·'두 번째로 싼 곳보다' 줄이 그대로 보이게)
ALTER TABLE hotel_price_history ADD COLUMN IF NOT EXISTS second_total_krw INT;      -- 두 번째로 싼 예약처 총액 (세금 포함 총액끼리 비교할 수 있을 때만)
ALTER TABLE hotel_price_history ADD COLUMN IF NOT EXISTS seller_count INT;          -- 비교한 예약처 수
ALTER TABLE hotel_price_history ADD COLUMN IF NOT EXISTS any_free_cancel BOOLEAN;   -- 무료 취소라고 온 예약처가 하나라도 있음 (모르면 null)
ALTER TABLE hotel_price_history ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ;    -- 이 가격을 외부에서 실제로 받은 시각

-- 2) 저장 함수: 새 칸까지 저장. 확인가는 '더 최근에 받은 값'일 때만 바꾼다 (늦게 끝난 옛 조회가 새 값을 덮지 않게)
CREATE OR REPLACE FUNCTION record_hotel_prices(rows JSONB)
RETURNS VOID
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO hotel_price_history AS h
    (property_token, hotel_name, place, stay_date, nights, adults, is_weekend, lead_days, price_kind,
     nightly_krw, total_krw, best_vendor, is_refundable, recorded_at,
     second_total_krw, seller_count, any_free_cancel, checked_at)
  SELECT DISTINCT ON (r.property_token, r.stay_date, r.nights, r.adults, r.price_kind, r.recorded_at)
    r.property_token, r.hotel_name, r.place, r.stay_date, r.nights, r.adults, r.is_weekend, r.lead_days, r.price_kind,
    r.nightly_krw, r.total_krw, r.best_vendor, r.is_refundable, r.recorded_at,
    r.second_total_krw, r.seller_count, r.any_free_cancel, r.checked_at
  FROM jsonb_to_recordset(rows) AS r(
    property_token TEXT, hotel_name TEXT, place TEXT, stay_date DATE, nights INT, adults INT, is_weekend BOOLEAN,
    lead_days INT, price_kind TEXT, nightly_krw INT, total_krw INT, best_vendor TEXT, is_refundable BOOLEAN, recorded_at DATE,
    second_total_krw INT, seller_count INT, any_free_cancel BOOLEAN, checked_at TIMESTAMPTZ)
  ORDER BY r.property_token, r.stay_date, r.nights, r.adults, r.price_kind, r.recorded_at, r.checked_at DESC NULLS LAST, r.nightly_krw
  ON CONFLICT ON CONSTRAINT hotel_price_history_day_key DO UPDATE SET
    nightly_krw = EXCLUDED.nightly_krw,
    total_krw = EXCLUDED.total_krw,
    best_vendor = EXCLUDED.best_vendor,
    is_refundable = EXCLUDED.is_refundable,
    lead_days = EXCLUDED.lead_days,
    second_total_krw = EXCLUDED.second_total_krw,
    seller_count = EXCLUDED.seller_count,
    any_free_cancel = EXCLUDED.any_free_cancel,
    checked_at = COALESCE(EXCLUDED.checked_at, now()),
    updated_at = now()
  -- 확인가(verified): 더 최근에 받은 값일 때만. 목록 예상가(list): 예전처럼 그날 가장 낮은 값만
  WHERE (EXCLUDED.price_kind = 'verified' AND (h.checked_at IS NULL OR EXCLUDED.checked_at IS NULL OR EXCLUDED.checked_at >= h.checked_at))
     OR (EXCLUDED.price_kind = 'list' AND EXCLUDED.nightly_krw < h.nightly_krw);
$$;
REVOKE ALL ON FUNCTION record_hotel_prices(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_hotel_prices(JSONB) TO service_role;

-- 3) 검색 저장분(stay_search_cache · flight_search_cache) 쓰기: 같은 키에 더 최근 checked_at 값이 있으면 바꾸지 않는다
CREATE OR REPLACE FUNCTION put_search_cache(p_table TEXT, p_key TEXT, p_kind TEXT, p_source TEXT, p_data JSONB, p_checked_at TIMESTAMPTZ)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_table NOT IN ('stay_search_cache', 'flight_search_cache') THEN
    RAISE EXCEPTION 'unknown table';
  END IF;
  EXECUTE format(
    'INSERT INTO %I AS c (cache_key, kind, source, data, checked_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (cache_key) DO UPDATE SET kind = EXCLUDED.kind, source = EXCLUDED.source, data = EXCLUDED.data, checked_at = EXCLUDED.checked_at
     WHERE EXCLUDED.checked_at >= c.checked_at', p_table)
  USING p_key, left(p_kind, 20), left(p_source, 20), p_data, COALESCE(p_checked_at, now());
END;
$$;
REVOKE ALL ON FUNCTION put_search_cache(TEXT, TEXT, TEXT, TEXT, JSONB, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION put_search_cache(TEXT, TEXT, TEXT, TEXT, JSONB, TIMESTAMPTZ) TO service_role;

-- 4) 크론 한 번의 실제 결과 (pg_cron 의 '1 row'는 요청을 보냈다는 뜻뿐이라 따로 남긴다)
CREATE TABLE IF NOT EXISTS cron_run_log (
  id BIGSERIAL PRIMARY KEY,
  job TEXT NOT NULL,                 -- check-prices
  requested INT NOT NULL DEFAULT 0,  -- 실제 유료 조회 요청 수
  saved_rows INT NOT NULL DEFAULT 0, -- 실제로 저장한 가격 기록 행 수
  failed INT NOT NULL DEFAULT 0,
  skipped TEXT,                      -- 건너뛴 이유 (쉼표로 이음: batch_quiet, batch_run_max, watch_none_due …)
  ms INT,
  detail JSONB,
  run_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cron_run_log_run_at ON cron_run_log (run_at DESC);
ALTER TABLE cron_run_log ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT ON cron_run_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE cron_run_log_id_seq TO service_role;

-- 확인용: 최근 크론 10번의 실제 결과
SELECT run_at, requested, saved_rows, failed, skipped FROM cron_run_log ORDER BY run_at DESC LIMIT 10;
