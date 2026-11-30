import { describe, expect, it } from "vitest";
import { pickLast } from "@/lib/last-checked";
import { cityLows, placeAliases } from "@/lib/home-cities";
import { batchCities, homeDefaultCond, planBatch, userConds } from "@/lib/home-batch-plan";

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
  it("손님이 찾은 조건 중 저장 시간이 곧 끝나는 것만, 체크인 7일 안은 뺀다", () => {
    const rows = [
      { place: "오사카", stay_date: "2026-12-20", nights: 2, adults: 2, updated_at: new Date(NOW - 12 * 3_600_000).toISOString() },
      { place: "오사카", stay_date: "2026-12-20", nights: 2, adults: 2, updated_at: new Date(NOW - 2 * 3_600_000).toISOString() }, // 아직 새것
      { place: "도쿄", stay_date: "2026-12-03", nights: 1, adults: 2, updated_at: new Date(NOW - 12 * 3_600_000).toISOString() }, // 7일 안
      { place: "방콕", stay_date: "2026-12-20", nights: 2, adults: 2, updated_at: new Date(NOW - 12 * 3_600_000).toISOString() }, // 배치 도시 아님
    ];
    const out = userConds(rows, ["osaka", "tokyo"], NOW);
    expect(out).toEqual([{ q: "오사카", checkIn: "2026-12-20", checkOut: "2026-12-22", adults: 2, why: "user" }]);
  });
  it("손님 조건이 먼저, 그다음 홈 도시를 실행마다 돌아가며 (겹치면 한 번만)", () => {
    const names = { osaka: "오사카", tokyo: "도쿄", fukuoka: "후쿠오카" };
    const user = [{ q: "오사카", checkIn: "2026-12-21", checkOut: "2026-12-23", adults: 2, why: "user" as const }];
    const plan = planBatch(user, ["osaka", "tokyo", "fukuoka"], names, 1, NOW);
    expect(plan.map((c) => `${c.q}:${c.why}`)).toEqual(["오사카:user", "도쿄:home", "후쿠오카:home"]);
  });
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
  it("묶음 글자: 개수 · 최저~최고, 모두 예상일 때만 ~", () => {
    expect(clusterLabel([{ price: 260000 }, { price: 420000, est: true }, { price: 300000 }])).toBe("3곳 · 26만~42만");
    expect(clusterLabel([{ price: 260000, est: true }, { price: 420000, est: true }])).toBe("2곳 · ~26만~42만");
    expect(clusterLabel([{ price: null }, { price: null }])).toBe("2곳");
  });
});

describe("Part 2: 항공 추천 꼬리표는 전체 목록으로 계산", () => {
  const f = (price: number, minutes: number) => ({ price, minutes, airlines: ["A"], logo: "", departTime: "2026-12-21 09:00", arriveTime: "2026-12-21 11:00", fromId: "ICN", toId: "KIX", stops: [], segments: [], layovers: [] });
  it("가장 낮은 가격·가장 짧은 비행은 사실일 때만", () => {
    const all = [f(300000, 120), f(280000, 150), f(320000, 110)];
    expect(pickTags(all[1], all, true)).toEqual(["가장 낮은 가격"]);
    expect(pickTags(all[2], all, true)).toEqual(["가는 편 가장 짧은 비행"]);
    expect(pickTags(all[0], all, false)).toEqual([]);
  });
});
