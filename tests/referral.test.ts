import { describe, expect, it } from "vitest";
import { newRefCode, shareUrl, validRef } from "@/lib/referral";
import { savedTitle } from "@/components/trip/SavingsCard";

describe("초대 링크·절약 카드", () => {
  it("초대 코드는 8글자 영소문자·숫자", () => {
    const c = newRefCode();
    expect(validRef(c)).toBe(true);
    expect(validRef("ABCDEFGH")).toBe(false);
    expect(validRef("abc")).toBe(false);
    expect(shareUrl("https://www.gollazyum.com/", "abcd2345")).toBe("https://www.gollazyum.com/?ref=abcd2345");
  });
  it("브랜드 이름 뒤 이/가", () => {
    expect(savedTitle(14000, "여행비서")).toBe("여행비서가 찾아 준 14,000원");
    expect(savedTitle(14000, "트립힌트")).toBe("트립힌트가 찾아 준 14,000원");
    expect(savedTitle(14000, "로보틴")).toBe("로보틴이 찾아 준 14,000원");
  });
});
