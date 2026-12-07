import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { recordAgeText } from "@/lib/checked-at";
import { homeLows, type HistoryRow } from "@/lib/usual-price";
import { airportChips, nearDateChips, routeChips } from "@/lib/flight-next";
import { airportShort } from "@/lib/airports";
import { PRICE_STATE_LABEL, priceStateOf } from "@/components/trip/PriceTag";
import { HELPER_TOPICS } from "@/lib/helper-topics";

const KST = (iso: string) => Date.parse(`${iso}T03:00:00Z`); // KST 12:00

describe("[수정 4/4-1] 가격 표시 3단계", () => {
  it("확인한 금액 = 방금 확인, 예전 확인값 = 지난 확인, 확인 전 = 확인 전", () => {
    expect(PRICE_STATE_LABEL[priceStateOf(false)]).toBe("방금 확인");
    expect(PRICE_STATE_LABEL[priceStateOf(true, true)]).toBe("지난 확인");
    expect(PRICE_STATE_LABEL[priceStateOf(true, false)]).toBe("확인 전");
  });
});

describe("[수정 4/4-2] 홈 낮은 숙소 기록 날짜", () => {
  it("오늘 기록 / N일 전 기록 (KST 날짜 기준)", () => {
    expect(recordAgeText("2026-12-07", KST("2026-12-07"))).toBe("오늘 기록");
    expect(recordAgeText("2026-12-04", KST("2026-12-07"))).toBe("3일 전 기록");
    expect(recordAgeText(null)).toBe("");
  });

  it("3일이 넘은 기록은 할인율이 커도 최근 기록 뒤로 (날짜를 주지 않을 때)", () => {
    const row = (d: string, total: number, tok: string): HistoryRow & { property_token: string } => ({ recorded_at: d, nights: 2, total_krw: total, is_weekend: false, property_token: tok });
    // 평소 가격은 기록일 바로 전 7일 창 (수정 2/4)
    const hist = [...["24", "25", "26", "27", "28"].map((d) => row(`2026-11-${d}`, 400000, "a")), ...["01", "02", "03", "04", "05"].map((d) => row(`2026-12-${d}`, 400000, "b"))];
    const recent = [
      { ...row("2026-12-01", 200000, "a"), hotel_name: "오래된", place: "osaka", stay_date: "2026-12-20" }, // 50% 낮음, 6일 전
      { ...row("2026-12-06", 340000, "b"), hotel_name: "최근", place: "osaka", stay_date: "2026-12-20" }, // 15% 낮음, 1일 전
    ];
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T03:00:00Z"));
    expect(homeLows(recent, hist).map((x) => x.name)).toEqual(["최근", "오래된"]);
    vi.useRealTimers();
    // 서버 라우트처럼 오늘 날짜를 주면 48시간보다 오래된 가격은 아예 배지에 쓰지 않는다 (수정 2/4)
    expect(homeLows(recent, hist, 6, "2026-12-07").map((x) => x.name)).toEqual(["최근"]);
  });
});

describe("[수정 4/4-3] 항공 실패·0편 다음 행동 칩", () => {
  const q = { from: "ICN", to: "TYO", depart: "2026-12-22", ret: "2026-12-25" };
  it("도시 전체 도착지는 공항 하나씩 좁히는 칩", () => {
    const c = airportChips(q, { TYO: ["NRT", "HND"] }, (x) => `도쿄 (${x})`);
    expect(c.map((x) => x.label)).toEqual(["나리타(NRT)만 보기", "하네다(HND)만 보기"]);
    expect(c[0].patch).toEqual({ to: "NRT", toLabel: "도쿄 (NRT)" });
    expect(airportChips({ ...q, to: "FUK" }, { TYO: ["NRT", "HND"] })).toEqual([]);
    expect(airportShort("KIX")).toBe("간사이");
  });
  it("하루 앞·뒤 날짜 (오는 날도 같이), 지난 날짜는 빼기", () => {
    expect(nearDateChips(q, "2026-12-07").map((x) => x.label)).toEqual(["하루 앞당겨 12/21~12/24", "하루 늦춰 12/23~12/26"]);
    expect(nearDateChips({ ...q, ret: "" }, "2026-12-22").map((x) => x.patch)).toEqual([{ depart: "2026-12-23", ret: "" }]);
  });
  it("인기 노선은 지금 도착지를 뺀다", () => {
    const r = routeChips(q, [{ to: "TYO", toLabel: "도쿄", name: "도쿄" }, { to: "OSA", toLabel: "오사카", name: "오사카" }]);
    expect(r).toEqual([{ label: "오사카 같은 날짜로", patch: { to: "OSA", toLabel: "오사카" } }]);
  });
});

describe("[수정 4/4-4·5] 비교표·문구", () => {
  const app = readFileSync("components/trip/TripApp.tsx", "utf8");
  it("비교표 '역까지' 줄은 추천 카드와 같은 값(stationOf)으로 늘 보인다", () => {
    expect(app).toContain("const st = stationOf(p.h);");
    expect(app).not.toContain("picks.some((p) => stationStraightOf(p.h))");
  });
  it("가격 알림 안내 문구", () => {
    expect(JSON.stringify(HELPER_TOPICS)).toContain("최근 기록된 같은 조건 가격과 견줘서 알려 드려요");
    expect(JSON.stringify(HELPER_TOPICS)).not.toContain("지난주 같은 조건 가격과 견줘서");
  });
});
