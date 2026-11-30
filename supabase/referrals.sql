-- 초대 링크(?ref=코드) 집계. Supabase SQL Editor에 이 파일 내용을 그대로 붙여 넣고 실행한다. 여러 번 실행해도 안전하다.
-- 로그인이 없어서 사람을 세지 않고 '코드별·날짜별 숫자'만 쌓는다. IP·기기 번호·이메일은 저장하지 않는다.
-- 서버만 SUPABASE_SERVICE_ROLE_KEY로 쓴다 (RLS 켜고 공개 정책 없음).

CREATE TABLE IF NOT EXISTS referral_counts (
  code TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('visit', 'join')), -- visit: 링크로 들어온 브라우저, join: 그 브라우저가 처음 가격 지킴이를 등록
  day DATE NOT NULL,
  n INT NOT NULL DEFAULT 0,
  PRIMARY KEY (code, kind, day)
);
ALTER TABLE referral_counts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION increment_referral(p_code TEXT, p_kind TEXT, p_day DATE)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO referral_counts (code, kind, day, n) VALUES (p_code, p_kind, p_day, 1)
  ON CONFLICT (code, kind, day) DO UPDATE SET n = referral_counts.n + 1;
$$;

GRANT ALL ON referral_counts TO service_role;
GRANT EXECUTE ON FUNCTION increment_referral(TEXT, TEXT, DATE) TO service_role;
