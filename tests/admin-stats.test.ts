import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildDays, rangeDays, watchLevel } from "@/lib/admin-days";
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
});
