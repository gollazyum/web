-- 가격 지킴이 2단계 (같은 방·같은 조건 비교, 호텔 최저가 안내). Supabase SQL Editor에 붙여 넣고 실행한다. 여러 번 실행해도 안전하다.
-- 실행 전에도 사이트는 지금처럼 돈다 (이 칸이 없으면 서버가 이 칸만 빼고 저장한다). 실행하면 객실 이름·조식과 호텔 최저가 기준가가 저장된다.
-- 서버만 SUPABASE_SERVICE_ROLE_KEY로 쓴다. 이 키는 보안 규칙(RLS)을 건너뛰므로 서버에만 두고 브라우저·화면에는 절대 넣지 않는다.
-- 서버 코드는 늘 기기 번호(device_token)로 그 기기의 예약만 읽고 쓴다.

ALTER TABLE watched_bookings ADD COLUMN IF NOT EXISTS extra JSONB;
-- extra 에 담는 것: roomName(객실 이름), breakfast(조식), same(같은 조건 최저 요금), hotel/other(호텔 최저가 기준가·최근값·안내한 가격)
-- 투숙객 이름·예약번호·연락처·결제정보는 담지 않는다

COMMENT ON COLUMN watched_bookings.watch_until IS '지켜보기 끝 (무료 취소 마감 하루 전, 한국 10~18시로 당김)';
GRANT ALL ON watched_bookings TO service_role;
