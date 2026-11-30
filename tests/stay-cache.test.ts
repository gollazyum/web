import { describe, expect, it } from "vitest";
import { isNearCheckIn, priceCacheSec, stayCacheSec } from "@/lib/stay-cache";

// 2026-11-25 10:00 KST
const NOW = Date.parse("2026-11-25T01:00:00Z");

describe("숙소 캐시 시간", () => {
  it("목록은 체크인과 상관없이 6시간", () => {
    expect(stayCacheSec("2026-11-25", NOW)).toBe(6 * 3600);
    expect(stayCacheSec("2026-12-02", NOW)).toBe(6 * 3600);
    expect(stayCacheSec("2026-12-03", NOW)).toBe(6 * 3600);
  });
  it("확인가는 12시간", () => {
    expect(priceCacheSec("2026-11-26", NOW)).toBe(12 * 3600);
    expect(priceCacheSec("2027-01-10", NOW)).toBe(12 * 3600);
  });
  it("7일 안인지는 한국 날짜로 센다 (UTC로는 전날 밤)", () => {
    expect(isNearCheckIn("2026-12-02", Date.parse("2026-11-24T16:00:00Z"))).toBe(true);
    expect(isNearCheckIn("2026-12-03", NOW)).toBe(false);
  });
});
