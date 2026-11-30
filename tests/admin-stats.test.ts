import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildDays, healthLights, monthCost, rangeDays, topCities, watchLevel } from "@/lib/admin-days";
import { searchMetric } from "@/lib/site-stats";

describe("관리자 통계", () => {
  it("오늘까지 n일 (한국 날짜)", () => {
    const now = Date.parse("2026-11-30T16:00:00Z"); // 한국 12/1 01시
    expect(rangeDays(3, now)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });

  it("날짜별로 묶는다 (등록 시각은 한국 날짜로)", () => {
    const rows = buildDays(["2026-11-29", "2026-11-30"], {
      stats: [
        { day: "2026-11-30", metric: "visit", n: 5 },
        { day: "2026-11-30", metric: "ai_chat", n: 2 },
        { day: "2026-11-30", metric: "ai_trip", n: 3 },
      ],
      usage: [{ usage_date: "2026-11-29", paid_check_count: 40 }],
      bookings: [{ created_at: "2026-11-29T15:30:00Z" }, { created_at: "2026-11-29T14:59:00Z" }],
      notices: null,
      refs: [{ day: "2026-11-30", kind: "visit", n: 1 }],
    });
    expect(rows[1].visit).toBe(5);
    expect(rows[1].ai).toBe(5);
    expect(rows[0].visit).toBe(0);
    expect(rows[0].paid).toBe(40);
    expect(rows[1].paid).toBe(0);
    expect(rows[0].registered).toBe(1);
    expect(rows[1].registered).toBe(1);
    expect(rows[1].notices).toBeNull();
    expect(rows[1].refVisit).toBe(1);
  });

  it("SQL 실행 전이면 '-'(null)", () => {
    const [r] = buildDays(["2026-11-30"], { stats: null, usage: null, bookings: null, notices: null, refs: null });
    expect(r.visit).toBeNull();
    expect(r.ai).toBeNull();
  });

  it("500건 단계", () => {
    expect(watchLevel(10)).toBe("ok");
    expect(watchLevel(400)).toBe("warn");
    expect(watchLevel(500)).toBe("over");
    expect(watchLevel(null)).toBeNull();
  });

  it("검색 종류", () => {
    expect(searchMetric({ engine: "google_hotels", q: "osaka" })).toBe("search_stay");
    expect(searchMetric({ engine: "google_hotels", property_token: "x" })).toBe("search_price");
    expect(searchMetric({ engine: "google_flights" })).toBe("search_flight");
    expect(searchMetric({ engine: "google_shopping" })).toBeNull();
  });

  it("인기 도시: 기간 안에서 합쳐 많은 순", () => {
    const stats = [
      { day: "2026-11-30", metric: "city_osaka", n: 3 },
      { day: "2026-11-29", metric: "city_osaka", n: 2 },
      { day: "2026-11-30", metric: "city_tokyo", n: 4 },
      { day: "2026-11-01", metric: "city_paris", n: 99 }, // 기간 밖
      { day: "2026-11-30", metric: "visit", n: 50 },
    ];
    const top = topCities(stats, ["2026-11-29", "2026-11-30"]);
    expect(top.map((c) => c.key)).toEqual(["osaka", "tokyo"]);
    expect(top[0]).toMatchObject({ label: "오사카", count: 5 });
  });

  it("이번 달 비용: 지금 속도로 월말 추정", () => {
    const c = monthCost(
      "2026-11-10",
      [
        { day: "2026-11-05", metric: "ai_tokens_in", n: 2_000_000 },
        { day: "2026-11-05", metric: "ai_tokens_out", n: 1_000_000 },
        { day: "2026-10-30", metric: "ai_tokens_in", n: 9_000_000 },
      ],
      [
        { usage_date: "2026-11-01", paid_check_count: 50 },
        { usage_date: "2026-11-09", paid_check_count: 50 },
        { usage_date: "2026-10-31", paid_check_count: 500 },
      ],
    );
    expect(c.paid).toBe(100);
    expect(c.paidProjected).toBe(300);
    expect(c.aiKrw).toBe(980); // ($0.2 + $0.5) × 1,400
  });

  it("신호등: 자동 확인이 멈추면 빨강, 한도 초과면 빨강", () => {
    const [today] = buildDays(["2026-11-30"], {
      stats: [
        { day: "2026-11-30", metric: "cron_run", n: 2 },
        { day: "2026-11-30", metric: "search_quota", n: 1 },
      ],
      usage: [],
      bookings: [],
      notices: [],
      refs: [],
    });
    const l = healthLights({ today, minutesToday: 600, paidCap: 100, left: null, emailFailedToday: 0, projectedPaid: null });
    expect(l.find((x) => x.key === "cron")?.level).toBe("bad");
    expect(l.find((x) => x.key === "search")?.level).toBe("bad");
    expect(l.find((x) => x.key === "ai")?.level).toBe("ok");
    expect(l.find((x) => x.key === "email")?.level).toBe("ok");
  });

  it("신호등: SQL 전이면 회색", () => {
    const [today] = buildDays(["2026-11-30"], { stats: null, usage: null, bookings: null, notices: null, refs: null });
    const l = healthLights({ today, minutesToday: 600, paidCap: 100, left: null, emailFailedToday: null, projectedPaid: null });
    expect(l.every((x) => x.level === "off")).toBe(true);
  });
});
