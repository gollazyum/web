-- TripHint 수정 3/4 (2026-12-07): 홈 '평소보다 낮은 숙소'(/api/home/lows) 읽기 속도용 인덱스 하나.
-- Supabase SQL Editor 에 이 내용을 통째로 붙여 넣고 [Run]. 여러 번 실행해도 안전하다. 행은 고치거나 지우지 않는다.
-- 최근 2일 기록(성인 2명)을 recorded_at 순으로 읽는 쿼리가 표 전체를 훑지 않게 한다.
-- (숙소별 지난 기록은 기존 idx_price_history_lookup (property_token, adults, stay_date) 를 쓴다)
CREATE INDEX IF NOT EXISTS idx_price_history_recent ON hotel_price_history (adults, recorded_at DESC);

-- 확인용
SELECT indexname FROM pg_indexes WHERE tablename = 'hotel_price_history' ORDER BY 1;
