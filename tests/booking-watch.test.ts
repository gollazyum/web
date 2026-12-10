import { describe, expect, it } from "vitest";
import { bestForRefundable, changedDays, dailyLows, daysLeft, bestOther, kstLocalToMs, nextCheckAt, NO_PROXY, noticeText, REBOOK_STEPS, parseWatchInput, shouldAlert, shouldHotelAlert, tooLate, watchUntil } from "@/lib/booking-watch";
import type { SellerRow } from "@/lib/hotels";

const H = 3_600_000;
// 2026-11-25 10:00 KST
const NOW = Date.parse("2026-11-25T01:00:00Z");

describe("가격 지킴이 규칙", () => {
  it("지켜보기 끝: 마감 24시간 전을 한국 낮(10~18시)으로 당긴다. 마감을 모르면 체크인 전날 18시를 마감으로 본다", () => {
    // 마감 12/10 23:59 → 하루 전 12/9 23:59 → 그날 18:00 KST (09:00Z)
    expect(new Date(watchUntil("2026-12-12", kstLocalToMs("2026-12-10T23:59")!)).toISOString()).toBe("2026-12-09T09:00:00.000Z");
    // 마감 12/10 15:00 → 12/9 15:00 (낮이라 그대로)
    expect(new Date(watchUntil("2026-12-12", kstLocalToMs("2026-12-10T15:00")!)).toISOString()).toBe("2026-12-09T06:00:00.000Z");
    // 마감 12/10 08:00 → 12/9 08:00 → 전날 12/8 18:00
    expect(new Date(watchUntil("2026-12-12", kstLocalToMs("2026-12-10T08:00")!)).toISOString()).toBe("2026-12-08T09:00:00.000Z");
    // 마감 모름: 체크인 전날 12/11 18:00 → 하루 전 12/10 18:00
    expect(new Date(watchUntil("2026-12-12", null)).toISOString()).toBe("2026-12-10T09:00:00.000Z");
  });

  it("지켜보기 끝까지 2시간도 안 남았거나 체크인이 오늘이면 등록하지 않는다", () => {
    expect(tooLate("2026-11-25", NOW + 100 * H, NOW)).toBe(true);
    expect(tooLate("2026-12-01", NOW + 1 * H, NOW)).toBe(true);
    expect(tooLate("2026-12-01", NOW + 3 * H, NOW)).toBe(false);
  });

  it("확인 간격: 14일 넘게 3일, 3~14일 하루, 3일 안 8시간. 늘 한국 낮 시간, 마지막은 끝 30분 전", () => {
    // NOW = 11/25 10:00 KST
    expect(nextCheckAt(NOW + 30 * 24 * H, NOW) - NOW).toBe(72 * H);
    expect(nextCheckAt(NOW + 10 * 24 * H, NOW) - NOW).toBe(24 * H);
    expect(nextCheckAt(NOW + 2 * 24 * H, NOW) - NOW).toBe(8 * H); // 18:00 KST → 다음 날 10시로
    const evening = NOW + 9 * H; // 19:00 KST
    expect(new Date(nextCheckAt(evening + 2 * 24 * H, evening)).toISOString()).toBe("2026-11-26T01:00:00.000Z"); // 03:00 → 그날 10시
    expect(nextCheckAt(NOW + 5 * H, NOW)).toBe(NOW + 5 * H - 30 * 60_000);
  });

  it("같은 조건 알림은 5,000원 이상 (비율 없음), 다시 알릴 때는 5,000원 더 내려야", () => {
    expect(shouldAlert(300000, 290000, null)).toBe(true);
    expect(shouldAlert(100000, 96000, null)).toBe(false);
    expect(shouldAlert(100000, 95000, null)).toBe(true);
    expect(shouldAlert(1000000, 990000, null)).toBe(true);
    expect(shouldAlert(300000, 290000, null, 20000)).toBe(false);
    expect(shouldAlert(300000, 286000, 290000)).toBe(false);
    expect(shouldAlert(300000, 285000, 290000)).toBe(true);
    expect(shouldAlert(300000, null, null)).toBe(false);
  });

  it("호텔 최저가 안내: 처음 본 값보다 비율(3%·10%) 이상 그리고 5,000원 이상", () => {
    expect(shouldHotelAlert(300000, 291000, null, 3)).toBe(true); // 3%
    expect(shouldHotelAlert(300000, 292000, null, 3)).toBe(false);
    expect(shouldHotelAlert(100000, 96500, null, 3)).toBe(false); // 3.5%지만 3,500원
    expect(shouldHotelAlert(300000, 270000, null, 10)).toBe(true);
    expect(shouldHotelAlert(300000, 271000, null, 10)).toBe(false);
    expect(shouldHotelAlert(300000, 280000, 291000, 3)).toBe(true); // 안내한 291,000원보다 3% 넘게 더
    expect(shouldHotelAlert(300000, 285000, 291000, 3)).toBe(false);
    expect(shouldHotelAlert(null, 200000, null, 3)).toBe(false);
  });

  it("무료취소 최저가: 무료 취소로 확인된 요금만, 마감이 예약보다 이른 요금은 뺀다", () => {
    const r = (key: string, cost: number, freeCancel?: boolean, freeCancelDate?: string) => ({ key, cost, freeCancel, freeCancelDate }) as unknown as SellerRow;
    expect(bestForRefundable([r("agoda", 100), r("trip", 120, true)])).toEqual({ price: 120, vendor: "trip", freeCancel: true });
    expect(bestForRefundable([r("agoda", 100), r("trip", 120)])).toBeNull();
    expect(bestForRefundable([r("agoda", 100, true, "2026-12-05"), r("trip", 120, true, "2026-12-11")], "2026-12-10")).toEqual({ price: 120, vendor: "trip", freeCancel: true });
    expect(bestOther([r("agoda", 100), r("trip", 90, true)])).toEqual({ price: 100, vendor: "agoda" });
  });

  it("등록 입력 검사", () => {
    const ok = { device: "abcdef0123456789abcd", token: "t", name: "호텔", place: "오사카", checkIn: "2026-12-10", checkOut: "2026-12-12", adults: 2, bookedPrice: 300000, bookedVendor: "agoda", freeCancelUntil: "2026-12-08T23:59" };
    expect(parseWatchInput(ok)).toMatchObject({ bookedPrice: 300000, freeCancelUntil: "2026-12-08T23:59" });
    expect(parseWatchInput({ ...ok, freeCancelUntil: "" })?.freeCancelUntil).toBeNull();
    expect(parseWatchInput({ ...ok, freeCancelUntil: "내일" })).toBeNull();
    expect(parseWatchInput({ ...ok, device: "x" })).toBeNull();
    expect(parseWatchInput({ ...ok, bookedPrice: 12.5 })).toBeNull();
    expect(parseWatchInput({ ...ok, checkOut: "2026-12-10" })).toBeNull();
    expect(parseWatchInput(ok)).toMatchObject({ roomName: null, breakfast: null, rooms: 1 });
    expect(parseWatchInput({ ...ok, roomName: "스탠다드 더블", breakfast: true, rooms: 2 })).toMatchObject({ roomName: "스탠다드 더블", breakfast: true, rooms: 2 });
    expect(parseWatchInput({ ...ok, rooms: 0 })).toBeNull();
    expect(parseWatchInput(ok)?.childAges).toEqual([]);
    expect(parseWatchInput({ ...ok, childAges: [5, 9] })?.childAges).toEqual([5, 9]);
    expect(parseWatchInput({ ...ok, childAges: [18] })).toBeNull();
  });
});

describe("알림 문구", () => {
  const base = { name: "신주쿠 그랑벨 호텔", checkIn: "2026-12-14", checkOut: "2026-12-16", booked: 354000 };
  it("같은 조건: 금액·순서·대신 취소 안 함", () => {
    const n = noticeText({ ...base, kind: "same", price: 340000, vendor: "아고다", taxIncluded: false });
    expect(n.title).toContain("14,000원 더 싸졌어요");
    expect(n.body).toContain("세금 포함으로 추정");
    expect(n.body).toContain(REBOOK_STEPS);
    expect(n.body).toContain(NO_PROXY);
  });
  it("호텔 최저가·그 밖의 요금: 비율과 직접 확인, 환불 불가 경고", () => {
    expect(noticeText({ ...base, kind: "hotel", price: 291000, base: 300000 }).title).toContain("3% 내려갔어요");
    expect(noticeText({ ...base, kind: "other", price: 270000, base: 300000 }).body).toContain("무료 취소가 사라질 수 있어요");
  });
  it("마감 하루 전 요약", () => {
    const n = noticeText({ ...base, kind: "final", checks: 12 });
    expect(n.body).toContain("총 12회 확인");
    expect(n.body).toContain("직접 한 번만 확인");
  });
});

describe("예약 상세 가격 변화", () => {
  it("하루 하나, 그날 가장 낮은 총액만 날짜 순으로", () => {
    const p = dailyLows([
      { recorded_at: "2026-12-03", total_krw: 300000 },
      { recorded_at: "2026-12-01", total_krw: 320000 },
      { recorded_at: "2026-12-03", total_krw: 290000 },
      { recorded_at: "2026-12-02", total_krw: null },
      { recorded_at: "bad", total_krw: 1 },
      { recorded_at: "2026-12-04", total_krw: 290000 },
    ]);
    expect(p).toEqual([{ d: "2026-12-01", v: 320000 }, { d: "2026-12-03", v: 290000 }, { d: "2026-12-04", v: 290000 }]);
    expect(changedDays(p)).toBe(1);
  });
  it("무료취소 남은 날은 한국 날짜로 센다", () => {
    const now = Date.parse("2026-12-10T15:30:00Z"); // 한국 12.11 00:30
    expect(daysLeft("2026-12-18T14:59:00Z", now)).toBe(7);
    expect(daysLeft("2026-12-10T16:00:00Z", now)).toBe(0);
  });
});
