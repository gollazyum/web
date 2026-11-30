import { describe, expect, it } from "vitest";
import fixture from "./fixtures/property-details-2026-11-30.json";
import { cancelDate, roomMatch, shapeRates, taxExclusiveAddress } from "@/lib/hotel-rates";
import { shapePrices } from "@/lib/hotel-prices";
import { sameCondition } from "@/lib/booking-watch";

// 2026-11-30 실제 응답(신주쿠 그랑벨, 12/14–16, 성인 2명, 한국·원화)에서 링크·사진만 뺀 것
const raw = fixture as unknown as Record<string, unknown>;

describe("객실별 요금 읽기", () => {
  it("취소 마감 날짜: 연도 없는 날짜를 체크인 기준으로 채운다", () => {
    expect(cancelDate("12월 11일", "2026-12-14")).toBe("2026-12-11");
    expect(cancelDate("Dec 11", "2026-12-14")).toBe("2026-12-11");
    expect(cancelDate("12월 28일", "2027-01-03")).toBe("2026-12-28");
    expect(cancelDate("12월 20일", "2026-12-14")).toBe("2025-12-20"); // 체크인보다 늦을 수 없어 전해로 (말이 안 되는 값은 견줄 때 걸러진다)
    expect(cancelDate("2월 30일", "2026-12-14")).toBeNull();
    expect(cancelDate("내일", "2026-12-14")).toBeNull();
  });

  it("실제 응답: 객실 정보가 오는 예약처만, 이상하게 싼 값은 뺀다", () => {
    const rates = shapeRates(raw.featured_prices, "2026-12-14");
    expect(new Set(rates.map((r) => r.vendor))).toEqual(new Set(["expedia", "hotels", "agoda", "booking"]));
    expect(rates.some((r) => r.total < 200000)).toBe(false); // 아고다 110,653원·143,988원 줄은 중앙값의 절반 미만이라 뺀다
    const bf = rates.find((r) => r.vendor === "expedia" && r.breakfast);
    expect(bf).toMatchObject({ freeCancel: true, freeCancelDate: "2026-12-11", guests: 2 });
    expect(rates.find((r) => r.vendor === "booking" && !r.freeCancel)?.total).toBe(348978);
  });

  it("shapePrices가 요금·예약처 취소 마감 날짜를 같이 담는다 (일본 주소 → 세금 전 표시 나라 아님)", () => {
    const p = shapePrices(raw);
    expect(p.rates?.length).toBeGreaterThan(5);
    expect(p.taxExclusive).toBeUndefined();
    expect(p.sources.some((s) => s.freeCancelDate === "2026-12-11")).toBe(true);
    expect(p.info?.address).toContain("Kabukicho"); // '이 숙소가 맞나요?' 확인에 보여 줄 주소
  });

  it("객실 이름 맞추기: 등급과 침대가 둘 다 같아야 same", () => {
    expect(roomMatch("이코노미 더블룸, 금연", "Economy Double Room - Non-smoking")).toBe("same");
    expect(roomMatch("이코노미 더블룸", "이코노미 더블룸 - 금연실")).toBe("same");
    expect(roomMatch("이코노미 더블룸, 금연", "이코노미 더블룸, 흡연")).toBe("unsure");
    expect(roomMatch("슈페리어 더블룸", "이코노미 더블룸")).toBe("unsure");
    expect(roomMatch("스탠다드 트윈룸", "스탠다드 더블룸")).toBe("unsure");
    expect(roomMatch("더블룸", "이코노미 더블룸")).toBe("unsure"); // 등급을 모르면 알리지 않는다
  });

  it("같은 조건: 무료 취소·마감 같거나 늦음·조식 유지·같은 방만", () => {
    const rates = shapeRates(raw.featured_prices, "2026-12-14");
    const base = { adults: 2, roomName: "이코노미 더블룸, 금연", deadline: "2026-12-11", taxExclusive: false };
    // 조식 없이 예약 → 무료 취소 이코노미 더블 최저 (부킹닷컴 359,770원 / 익스피디아 354,689원)
    expect(sameCondition(rates, { ...base, breakfast: false })).toMatchObject({ total: 354689, vendor: "expedia" });
    // 조식 포함으로 예약 → 조식 포함 요금만
    expect(sameCondition(rates, { ...base, breakfast: true })?.breakfast).toBe(true);
    // 마감이 12/12인 예약 → 12/11 마감 요금은 더 일러서 뺀다
    expect(sameCondition(rates, { ...base, breakfast: false, deadline: "2026-12-12" })).toBeNull();
    // 조식·객실 이름·마감 중 하나라도 모르면 견주지 않는다
    expect(sameCondition(rates, { ...base, breakfast: null })).toBeNull();
    expect(sameCondition(rates, { ...base, breakfast: false, roomName: null })).toBeNull();
    // 미국·캐나다: 세금 포함 칸으로 확인된 값만
    expect(sameCondition(rates, { ...base, breakfast: false, taxExclusive: true })).toMatchObject({ total: 402691, taxIncluded: true });
  });

  it("미국·캐나다 주소", () => {
    expect(taxExclusiveAddress("123 Main St, New York, NY 10001")).toBe(true);
    expect(taxExclusiveAddress("미국 하와이 호놀룰루")).toBe(true);
    expect(taxExclusiveAddress("2 Chome-14-5 Kabukicho, Shinjuku City, Tokyo 160-0021 일본")).toBe(false);
  });
});
