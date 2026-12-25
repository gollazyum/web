import { describe, expect, it } from "vitest";
import { bizOr } from "@/lib/site";

describe("bizOr", () => {
  it("자리표시자나 빈 값이면 대신 보일 말을 쓴다", () => {
    expect(bizOr("[상호]", "TripHint")).toBe("TripHint");
    expect(bizOr("", "TripHint")).toBe("TripHint");
    expect(bizOr(undefined, "TripHint")).toBe("TripHint");
  });
  it("채워진 값은 그대로 쓴다", () => {
    expect(bizOr(" 트립힌트 주식회사 ", "TripHint")).toBe("트립힌트 주식회사");
  });
});
