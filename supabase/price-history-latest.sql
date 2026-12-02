-- 2026-11-30 가격 맞추기: 예약처 확인가를 '그날 가장 낮은 값' 대신 '마지막으로 확인한 값'으로 저장한다.
-- Supabase SQL Editor에 이 파일 내용을 통째로 붙여 넣고 실행한다. 여러 번 실행해도 안전하다.
-- 함수(record_hotel_prices)만 바꾼다. 이미 쌓인 가격 기록은 고치거나 지우지 않는다.

CREATE OR REPLACE FUNCTION record_hotel_prices(rows JSONB)
RETURNS VOID
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO hotel_price_history AS h
    (property_token, hotel_name, place, stay_date, nights, adults, is_weekend, lead_days, price_kind,
     nightly_krw, total_krw, best_vendor, is_refundable, recorded_at)
  SELECT DISTINCT ON (r.property_token, r.stay_date, r.nights, r.adults, r.price_kind, r.recorded_at)
    r.property_token, r.hotel_name, r.place, r.stay_date, r.nights, r.adults, r.is_weekend, r.lead_days, r.price_kind,
    r.nightly_krw, r.total_krw, r.best_vendor, r.is_refundable, r.recorded_at
  FROM jsonb_to_recordset(rows) AS r(
    property_token TEXT, hotel_name TEXT, place TEXT, stay_date DATE, nights INT, adults INT, is_weekend BOOLEAN,
    lead_days INT, price_kind TEXT, nightly_krw INT, total_krw INT, best_vendor TEXT, is_refundable BOOLEAN, recorded_at DATE)
  ORDER BY r.property_token, r.stay_date, r.nights, r.adults, r.price_kind, r.recorded_at, r.nightly_krw
  ON CONFLICT ON CONSTRAINT hotel_price_history_day_key DO UPDATE SET
    nightly_krw = EXCLUDED.nightly_krw,
    total_krw = EXCLUDED.total_krw,
    best_vendor = EXCLUDED.best_vendor,
    is_refundable = EXCLUDED.is_refundable,
    lead_days = EXCLUDED.lead_days,
    updated_at = now()
  -- 예약처 확인가(verified)는 늘 마지막으로 확인한 값으로 바꾼다 (화면에 보인 값 = 저장값, updated_at = 그 값을 받은 시각).
  -- 목록 예상가(list)는 예전처럼 그날 가장 낮은 값만 남긴다 ('평소 가격' 기록용)
  WHERE EXCLUDED.price_kind = 'verified' OR EXCLUDED.nightly_krw < h.nightly_krw;
$$;

REVOKE ALL ON FUNCTION record_hotel_prices(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_hotel_prices(JSONB) TO service_role;
