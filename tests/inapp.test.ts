import { describe, expect, it } from "vitest";
import { detectInApp, externalOpenUrl } from "@/lib/inapp";

const KAKAO_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5";
const INSTA_AND = "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 Instagram 310.0.0.0";
const INSTA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 310.0.0.0";
const NAVER = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.5.1)";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

describe("인앱 브라우저 알아보기", () => {
  it("카카오톡·인스타그램·네이버 앱을 알아본다", () => {
    expect(detectInApp(KAKAO_IOS)).toBe("kakao");
    expect(detectInApp(INSTA_AND)).toBe("instagram");
    expect(detectInApp(NAVER)).toBe("naver");
  });
  it("일반 브라우저는 안내하지 않는다", () => {
    expect(detectInApp(SAFARI)).toBeNull();
  });
  it("카카오톡은 외부 브라우저 열기 주소를 만든다", () => {
    expect(externalOpenUrl("kakao", "https://www.gollazyum.com/?q=오사카", KAKAO_IOS)).toBe(
      "kakaotalk://web/openExternal?url=" + encodeURIComponent("https://www.gollazyum.com/?q=오사카"),
    );
  });
  it("안드로이드는 intent 주소, iOS의 다른 앱은 방법 안내만", () => {
    expect(externalOpenUrl("instagram", "https://www.gollazyum.com/trips", INSTA_AND)).toBe(
      "intent://www.gollazyum.com/trips#Intent;scheme=https;action=android.intent.action.VIEW;end",
    );
    expect(externalOpenUrl("instagram", "https://www.gollazyum.com/", INSTA_IOS)).toBeNull();
  });
});
