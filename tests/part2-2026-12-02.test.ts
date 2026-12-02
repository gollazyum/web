import { describe, expect, it } from "vitest";
import { budgetLead, budgetTag, endDot, stationStraightOf } from "@/lib/stay-reason";
import { stayPillText } from "@/lib/stay-dates";
import { clusterParts } from "@/lib/map-pins";
import { departTag, sortSummary, strictLowest, vsFirst } from "@/lib/flight-tags";
import { sellerCountText } from "@/components/trip/seller-count";
import { readBudget, totalBudget } from "@/lib/budget-read";
import type { FlightOption } from "@/lib/flights";

describe("Part 2-1 예약처 수", () => {
  it("2곳 이상만 'N곳', 1곳은 이름, 0곳·모름은 숨김", () => {
    expect(sellerCountText({ count: 3, seller: "agoda" })).toBe("예약처 3곳");
    expect(sellerCountText({ count: 1, seller: "agoda" })).toBe("아고다");
    expect(sellerCountText({ count: 0 })).toBe("");
    expect(sellerCountText({ count: null })).toBe("");
    expect(sellerCountText({ count: 2, none: true })).toBe("");
  });
});

describe("Part 2-3 예산 꼬리표", () => {
  it("1박 예산은 박수를 곱해 총예산으로", () => {
    const b = readBudget("오사카 2박, 1박 20만 원")!;
    expect(totalBudget(b, 2)).toBe(400000);
  });
  it("확인한 총액만 비교, 예상가는 '가격 확인 전'", () => {
    expect(budgetTag({ value: 380000, verified: true, none: false }, 400000)?.text).toBe("조건에 맞아요");
    expect(budgetTag({ value: 452000, verified: true, none: false }, 400000)?.text).toBe("예산보다 52,000원 높아요");
    expect(budgetTag({ value: 452000, verified: false, none: false }, 400000)?.text).toBe("가격 확인 전");
    expect(budgetTag({ value: null, verified: false, none: false }, 400000)?.text).toBe("가격 확인 전");
    expect(budgetTag({ value: 1, verified: true, none: false }, 0)).toBeNull();
  });
  it("맞는 곳 0곳이면 깨진 문장 대신 가까운 후보 안내", () => {
    expect(budgetLead(40, 0, 3)).toBe("예산 안의 확인된 숙소가 없어 조건에 가장 가까운 후보 3곳을 보여드릴게요.");
    expect(budgetLead(40, 2, 3)).toContain("2곳");
  });
});

describe("Part 2-2·5 비교표·마침표", () => {
  it("역까지는 직선 거리 형식만 (좌표 없으면 null)", () => {
    expect(stationStraightOf({ gps: null })).toBeNull();
    const s = stationStraightOf({ gps: [34.6654, 135.5011] }); // 난바 근처
    if (s) expect(s.text).toMatch(/^직선 (\d+m|\d+\.\dkm)$/);
  });
  it("마침표는 한 번만", () => {
    expect(endDot("역에서 가까워요")).toBe("역에서 가까워요.");
    expect(endDot("역에서 가까워요.")).toBe("역에서 가까워요.");
    expect(endDot("")).toBe("");
  });
});

describe("Part 2-4 날짜 알약", () => {
  it("한국어 요일과 박수", () => {
    expect(stayPillText("2026-12-04", "2026-12-06")).toBe("12/4(금) – 12/6(일) · 2박");
  });
  it("날짜가 없으면 지어내지 않는다", () => {
    expect(stayPillText("", "")).toBe("날짜 선택");
    expect(stayPillText("2026-12-06", "2026-12-04")).toBe("날짜 선택");
  });
});

describe("Part 2-8 묶음 핀", () => {
  it("확인가가 하나라도 있으면 확인한 최저가, 모두 예상이면 ~ 하나", () => {
    expect(clusterParts([{ price: 171000, est: true }, { price: 295000 }])).toEqual({ count: "2곳", price: "29.5만", est: false });
    expect(clusterParts([{ price: 171000, est: true }, { price: 295000, est: true }])).toEqual({ count: "2곳", price: "~17.1만", est: true });
  });
});

const fo = (o: Partial<FlightOption>) => ({ price: 300000, airlines: ["A"], logo: "", departTime: "2026-12-19 09:00", arriveTime: "2026-12-19 11:20", fromId: "ICN", toId: "KIX", minutes: 140, stops: [], segments: [], layovers: [], ...o }) as FlightOption;

describe("Part 2-14 항공", () => {
  it("새벽·심야 출발", () => {
    expect(departTag("2026-12-19 05:59")).toBe("새벽 출발");
    expect(departTag("2026-12-19 06:00")).toBe("");
    expect(departTag("2026-12-19 22:00")).toBe("심야 출발");
    expect(departTag(undefined)).toBe("");
  });
  it("'가장'은 단독 1등 + 15분 차이", () => {
    expect(strictLowest([100, 114], 100, 15)).toBe(false);
    expect(strictLowest([100, 115], 100, 15)).toBe(true);
    expect(strictLowest([100, 100, 200], 100, 15)).toBe(false);
  });
  it("정렬 요약: 낮은 가격순 = 목록 최저가", () => {
    const list = [fo({ price: 320000, minutes: 130 }), fo({ price: 280000, minutes: 150 })];
    expect(sortSummary(list, "price")).toBe("280,000원 · 2시간 30분");
    expect(sortSummary([fo({ minutes: 0 })], "price")).toBeNull();
  });
  it("추천 2·3번 비교", () => {
    const a = fo({ price: 300000, minutes: 150 });
    const b = fo({ price: 330000, minutes: 130 });
    expect(vsFirst(a, b, false)).toBe("1번보다 +30,000원 · 20분 짧음");
    expect(vsFirst(a, b, true)).toBe("1번보다 +30,000원 · 가는 편 20분 짧음");
    expect(vsFirst(a, b, true, 140, 135)).toBe("1번보다 +30,000원 · 25분 짧음");
    expect(vsFirst(b, a, false)).toBeNull();
  });
});
