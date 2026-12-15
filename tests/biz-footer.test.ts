import { describe, expect, it } from "vitest";
import { isBizFilled } from "@/lib/site";

describe("푸터 사업자 정보: 자리표시자는 숨긴다", () => {
  it("대괄호 자리표시자·빈 값은 숨김", () => {
    expect(isBizFilled("[상호]")).toBe(false);
    expect(isBizFilled("  [사업장 주소] ")).toBe(false);
    expect(isBizFilled("")).toBe(false);
  });
  it("채운 값은 보임", () => {
    expect(isBizFilled("트립힌트")).toBe(true);
    expect(isBizFilled("123-45-67890")).toBe(true);
  });
});
