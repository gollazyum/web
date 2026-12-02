import { describe, expect, it } from "vitest";
import { pickLast } from "@/lib/last-checked";
import { cityLows, placeAliases } from "@/lib/home-cities";
import { batchCities, homeDefaultCond } from "@/lib/home-batch-plan";

const NOW = Date.parse("2026-11-30T03:00:00Z"); // 한국 12:00

describe("마지막 확인가 (token + 날짜 + 박 수 + 인원만)", () => {
  it("숙소마다 가장 최근 확인 시각의 줄 하나, 빈 총액은 건너뛴다", () => {
    const rows = [
      { property_token: "a", total_krw: 300000, nightly_krw: 150000, best_vendor: "Agoda", updated_at: "2026-11-28T01:00:00Z" },
      { property_token: "a", total_krw: 320000, nightly_krw: 160000, best_vendor: "Trip.com", updated_at: "2026-11-29T01:00:00Z" },
      { property_token: "b", total_krw: null, nightly_krw: 90000, best_vendor: null, updated_at: "2026-11-29T01:00:00Z" },
      { property_token: "c", total_krw: 0, nightly_krw: 90000, best_vendor: null, updated_at: "2026-11-29T01:00:00Z" },
    ];
    const out = pickLast(rows, 2);
    expect(out).toEqual([{ token: "a", total: 320000, vendor: "Trip.com", at: Date.parse("2026-11-29T01:00:00Z") }]);
  });
});

describe("홈 카드 가격: 한·영 도시 이름을 같이 읽는다", () => {
  it("별칭에 한글·영문 키가 모두 들어간다", () => {
    const a = placeAliases(["오사카", "다낭"]);
    expect(a).toEqual(expect.arrayContaining(["오사카", "osaka", "다낭", "danang", "da nang"]));
  });
  it("'osaka' 기록과 '오사카' 기록 중 가장 싼 값", () => {
    const recent = [
      { place: "오사카", total_krw: 250000, recorded_at: "2026-11-30" },
      { place: "osaka", total_krw: 210000, recorded_at: "2026-11-30", updated_at: "2026-11-30T01:00:00Z" },
      { place: "후쿠오카", total_krw: null, recorded_at: "2026-11-30" },
    ];
    const out = cityLows(recent, [], ["오사카", "후쿠오카"]);
    expect(out).toEqual([{ place: "오사카", from: 210000, pct: null, at: "2026-11-30T01:00:00Z" }]);
  });
});

describe("정기 갱신 계획", () => {
  it("홈 기본 조건은 3주 뒤 2박 성인 2 (한국 날짜)", () => {
    expect(homeDefaultCond(NOW)).toEqual({ checkIn: "2026-12-21", checkOut: "2026-12-23", adults: 2 });
  });
  it("도시 기본값은 오사카·도쿄·후쿠오카, 환경변수로 바꿀 수 있다", () => {
    expect(batchCities(undefined)).toEqual(["osaka", "tokyo", "fukuoka"]);
    expect(batchCities("삿포로, Osaka")).toEqual(["sapporo", "osaka"]);
  });
  // 손님 조건 갱신·실행마다 도시 돌리기는 2026-12-02 고정 관찰 날짜 묶음으로 바뀜 (tests/part1-2026-12-02.test.ts)
});

import { clusterLabel, clusterPins } from "@/lib/map-pins";
import { pickTags } from "@/components/trip/Flights";

describe("Part 2: 지도 묶음 핀", () => {
  it("말풍선이 겹치는 핀만 묶고, 고른 핀은 묶지 않는다", () => {
    const pts = [
      { id: "a", x: 100, y: 100, w: 50, h: 28 },
      { id: "b", x: 120, y: 105, w: 50, h: 28 },
      { id: "c", x: 300, y: 100, w: 50, h: 28 },
      { id: "d", x: 110, y: 100, w: 50, h: 28, fixed: true },
    ];
    expect(clusterPins(pts)).toEqual([["a", "b"]]);
  });
  // 2026-12-02 Part 2-8: 범위 대신 '[N곳] 최저가' 하나 (확인한 가격이 있으면 확인한 최저가)
  it("묶음 글자: 개수 + 최저가 하나, 모두 예상일 때만 ~", () => {
    expect(clusterLabel([{ price: 260000 }, { price: 420000, est: true }, { price: 300000 }])).toBe("3곳 26만");
    expect(clusterLabel([{ price: 200000, est: true }, { price: 420000 }])).toBe("2곳 42만");
    expect(clusterLabel([{ price: 260000, est: true }, { price: 420000, est: true }])).toBe("2곳 ~26만");
    expect(clusterLabel([{ price: null }, { price: null }])).toBe("2곳");
  });
});

describe("Part 2: 항공 추천 꼬리표는 전체 목록으로 계산", () => {
  const f = (price: number, minutes: number) => ({ price, minutes, airlines: ["A"], logo: "", departTime: "2026-12-21 09:00", arriveTime: "2026-12-21 11:00", fromId: "ICN", toId: "KIX", stops: [], segments: [], layovers: [] });
  it("가장 낮은 가격·가장 짧은 비행은 사실일 때만", () => {
    // 2026-12-02 Part 2-14: '가장 짧은'은 2등보다 15분 이상 짧을 때만
    const all = [f(300000, 125), f(280000, 150), f(320000, 110)];
    expect(pickTags(all[1], all, true)).toEqual(["가장 낮은 가격"]);
    expect(pickTags(all[2], all, true)).toEqual(["가는 편 가장 짧은 비행"]);
    const close = [f(300000, 120), f(280000, 150), f(320000, 110)];
    expect(pickTags(close[2], close, true)).toEqual([]);
    expect(pickTags(all[0], all, false)).toEqual([]);
  });
});
