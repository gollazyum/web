import { describe, expect, it } from "vitest";
import { verifiedRow } from "@/lib/price-history-rows";
import { savedOptions } from "@/lib/saved-list-shape";
import { listLow } from "@/lib/home-cities";
import { placeForRecord, placeLabel } from "@/lib/city-key";
import { staleText } from "@/lib/checked-at";
import type { HotelSource } from "@/lib/hotels";

const src = (name: string, perNight: number, total: number | null): HotelSource => ({ name, logo: "", perNight, total, link: "", official: false }) as unknown as HotelSource;
const q = { checkIn: "2026-12-21", checkOut: "2026-12-23", adults: 2, childAges: [] };

describe("2026-11-30 가격 맞추기", () => {
  it("확인가 기록은 화면처럼 총액이 가장 낮은 예약처를 고른다 (1박 요금이 아니라)", () => {
    const row = verifiedRow("t", "호텔", [src("Klook", 90_000, 230_000), src("Expedia", 95_000, 200_000)], q, Date.parse("2026-11-30T05:00:00Z"));
    expect(row?.best_vendor).toBe("Expedia");
    expect(row?.total_krw).toBe(200_000);
  });

  it("새 기록의 place는 아는 도시면 영어 슬러그, 모르면 입력 그대로", () => {
    expect(placeForRecord("오사카")).toBe("osaka");
    expect(placeForRecord("도쿄도")).toBe("tokyo");
    expect(placeForRecord("어딘가모를곳")).toBe("어딘가모를곳");
    expect(placeLabel("osaka")).toBe("오사카");
    expect(placeLabel("오사카")).toBe("오사카");
  });

  it("홈 카드: 저장 목록의 가장 낮은 총액과 받은 시각, 빈 금액은 뺀다", () => {
    expect(listLow({ options: [{ total: null, perNight: null }, { total: 300_000, perNight: 150_000 }, { total: null, perNight: 100_000 }], at: 5 }, 2)).toEqual({ from: 200_000, at: 5 });
    expect(listLow({ options: [{ total: null, perNight: null }] }, 2)).toBeNull();
    expect(listLow(null, 2)).toBeNull();
  });

  it("검색이 막혔을 때: 가장 최근 기록일의 목록만, 숙소당 한 줄, 낮은 순", () => {
    const rows = [
      { property_token: "a", hotel_name: "A", nightly_krw: 100_000, total_krw: 210_000, best_vendor: null, recorded_at: "2026-11-30", updated_at: "2026-11-30T03:00:00Z" },
      { property_token: "b", hotel_name: "B", nightly_krw: 80_000, total_krw: null, best_vendor: null, recorded_at: "2026-11-30", updated_at: "2026-11-30T04:00:00Z" },
      { property_token: "c", hotel_name: "C", nightly_krw: 10_000, total_krw: 20_000, best_vendor: null, recorded_at: "2026-11-29", updated_at: "2026-11-29T04:00:00Z" },
    ];
    const out = savedOptions(rows, [{ property_token: "a", name: "에이 호텔", lat: 1, lng: 2, star_rating: 4, rating: 8.5, reviews_count: 10, thumbnail_url: null }], 2);
    expect(out.options.map((o) => o.token)).toEqual(["b", "a"]);
    expect(out.options[1].name).toBe("에이 호텔");
    expect(out.options[0].priceSource).toBeNull();
    expect(out.at).toBe(Date.parse("2026-11-30T04:00:00Z"));
  });

  it("12시간 지난 확인가 줄", () => {
    const now = Date.parse("2026-11-30T12:00:00Z");
    expect(staleText(Date.parse("2026-11-29T23:13:00Z"), now)).toBe("12시간 전 확인 · 11월 30일 08:13 · 변동 가능");
  });
});
