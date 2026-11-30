-- 가격 지킴이 3단계 (알림함 + 이메일 알림). Supabase SQL Editor에 이 파일 내용을 그대로 붙여 넣고 실행한다. 여러 번 실행해도 안전하다.
-- 실행 전에도 사이트는 지금처럼 돈다 (알림 기록·이메일만 건너뛴다).
-- 서버만 SUPABASE_SERVICE_ROLE_KEY로 쓴다. 이 키는 보안 규칙(RLS)을 건너뛰므로 서버에만 두고 브라우저·화면에는 절대 넣지 않는다.
-- 서버 코드는 늘 기기 번호(device_token)로 그 기기의 알림·이메일만 읽고 쓴다.

-- 1. 알림함 (사이트 안 알림 기록)
CREATE TABLE IF NOT EXISTS watch_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_token TEXT NOT NULL,
  watch_id UUID,
  kind TEXT NOT NULL CHECK (kind IN ('same', 'hotel', 'other', 'final')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ,
  email_status TEXT NOT NULL DEFAULT 'none' CHECK (email_status IN ('none', 'pending', 'sent', 'failed'))
);
CREATE INDEX IF NOT EXISTS idx_notices_device ON watch_notices (device_token, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notices_email ON watch_notices (email_status) WHERE email_status = 'pending';
ALTER TABLE watch_notices ENABLE ROW LEVEL SECURITY;

-- 2. 알림 받을 이메일 (이용자가 동의하고 직접 입력한 본인 이메일만. 예약 확인서의 이름·예약번호·연락처·결제정보는 저장하지 않는다)
CREATE TABLE IF NOT EXISTS notify_contacts (
  device_token TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  consent_at TIMESTAMPTZ NOT NULL,
  unsubscribe_token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE notify_contacts ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON watch_notices, notify_contacts TO service_role;
