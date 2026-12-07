import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cleanCopy, pickNote, stayReason } from "@/lib/trip";
import { masterCityKey, placeKeyForSave, placeKeysForRead } from "@/lib/city-key";
import { callerOf, emptyOf, targetOf } from "@/lib/paid-log";
import { listRows } from "@/lib/price-history-rows";
import { okListRow } from "@/lib/price-history";
import type { HotelOption } from "@/lib/hotels";

describe("수정 2-1 도우미 문구", () => {
  it("[3곳] · [1번] 같은 내부 꼬리표는 지운다", () => {
    expect(cleanCopy("[3곳] 조용한 곳 위주로 보여 드릴게요")).toBe("조용한 곳 위주로 보여 드릴게요");
    expect(cleanCopy("[1번]은 대욕장이 있어요, [2]도 좋아요")).toBe("대욕장이 있어요, 좋아요");
    expect(cleanCopy("[3곳]조용한 곳")).toBe("조용한 곳");
    expect(stayReason("[숙소] 후기 만족도가 높아요")).toBe("후기 만족도가 높아요");
  });
  it("고르다 계열은 바꿔 쓴다", () => {
    expect(cleanCopy("마음에 드는 곳을 고르세요")).toBe("마음에 드는 곳을 찾세요");
  });
  it("역 거리 데이터가 있으면 '역 거리는 예약 사이트에서 확인' 안내를 뺀다", () => {
    expect(pickNote("역 거리는 예약 사이트에서 확인해 주세요", true)).toBe("");
    expect(pickNote("역 거리는 예약 사이트에서 확인해 주세요", false)).toBe("역 거리는 예약 사이트에서 확인해 주세요");
  });
});

describe("수정 2-7 place 키", () => {
  it("저장은 영문 소문자 키, 모르면 null", () => {
    expect(placeKeyForSave("도쿄도")).toBe("tokyo");
    expect(placeKeyForSave("Osaka")).toBe("osaka");
    expect(placeKeyForSave("호텔 그레이서리 어딘가")).toBeNull();
    expect(placeKeyForSave("")).toBeNull();
  });
  it("읽을 때는 영문 키와 한글 별칭을 함께", () => {
    const keys = placeKeysForRead("tokyo");
    expect(keys).toEqual(expect.arrayContaining(["tokyo", "도쿄", "도쿄도"]));
  });
  it("hotels_master: 숙소 이름은 도시 키가 되지 않는다", () => {
    expect(masterCityKey("The Ritz London Hotel")).toBe("london");
    expect(masterCityKey("Mystery Resort")).toBe("unknown");
    expect(masterCityKey("오사카")).toBe("osaka");
  });
});

describe("수정 2-5 유료 호출 기록", () => {
  it("출처·대상·빈 결과", () => {
    expect(callerOf("batch")).toBe("cron");
    expect(callerOf("manual_refresh")).toBe("user_refresh");
    expect(callerOf("guest", new Request("https://x", { headers: { "x-triphint-caller": "ai_chat" } }))).toBe("ai_chat");
    expect(callerOf("guest")).toBe("user_search");
    expect(targetOf({ engine: "google_flights" })).toBe("flight");
    expect(targetOf({ engine: "google_hotels", property_token: "t" })).toBe("hotel_verified");
    expect(targetOf({ engine: "google_hotels" })).toBe("hotel_list");
    expect(emptyOf({ engine: "google_flights" }, { best_flights: [], other_flights: [] })).toBe(true);
    expect(emptyOf({ engine: "google_hotels" }, { properties: [{}] })).toBe(false);
  });
});

describe("수정 2-9 빈 가격 행", () => {
  const h = (total: number | null): HotelOption => ({ token: "t", name: "n", image: "", images: [], kind: "", amenities: [], deal: "", gps: null, stars: 3, rating: 4, reviews: 1, perNight: 50000, total, priceSource: null, sources: [], near: null, freeCancel: false });
  const q = { checkIn: "2099-01-01", checkOut: "2099-01-03", adults: 2, childAges: [], place: "osaka" };
  it("목록 예상가는 총액이 없거나 0이면 만들지 않는다", () => {
    expect(listRows([h(null)], q)).toHaveLength(0);
    expect(listRows([h(0)], q)).toHaveLength(0);
    expect(listRows([h(100000)], q)).toHaveLength(1);
  });
  it("저장 직전에도 list 빈 총액 줄은 거른다", () => {
    const [row] = listRows([h(100000)], q);
    expect(okListRow(row)).toBe(true);
    expect(okListRow({ ...row, total_krw: null })).toBe(false);
    expect(okListRow({ ...row, price_kind: "verified", total_krw: null })).toBe(true);
  });
});
