import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { datesFromText, fixStayPair, monthCheckIn, nightsBetween, resolveStayDates } from "@/lib/stay-dates";
import { isMonitorReq, MONITOR_HEADER } from "@/lib/monitor";
import { serpSearch } from "@/lib/serpapi";
import { rankStays, stationMinutes, type RankItem } from "@/lib/stay-rank";
import { countPaidCall } from "@/lib/paid-usage";
import { CITY_LOCK_MS, inQuietHours, observationDates, planBatch } from "@/lib/home-batch-plan";
import { checkedText, needsRecheck } from "@/lib/checked-at";
import { canonicalCityQuery, knownCityKey, placeVariants } from "@/lib/city-key";
import { flightCacheSec } from "@/lib/durable-cache";

const TOKEN = "monitor-token-1234567890";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ---------- A-1 날짜 ----------
describe("A-1 숙박 날짜 규칙", () => {
  it("/chat 예시 문장: 5번 불러도 같은 날짜, 체크아웃 > 체크인", () => {
    const text = "12월 오사카 2박, 30만 원 안에서 역 가까운 곳";
    // AI가 지난 체크인(12-01)과 체크아웃(12-03)을 주던 예전 고장 상황도 넣는다
    const ais = [{}, { checkIn: "2026-12-01", checkOut: "2026-12-03" }, { checkIn: "2026-12-04" }, { checkOut: "2026-12-03" }, { nights: 2 }];
    const out = ais.map((ai) => resolveStayDates(text, "2026-12-02", ai));
    for (const o of out) expect(o).toEqual({ checkIn: "2026-12-04", checkOut: "2026-12-06", nights: 2 });
  });

  it("달만 말하면 그 달 첫 금요일, 지났으면 오늘+7일 뒤 가장 가까운 금요일", () => {
    expect(monthCheckIn(1, "2026-12-02")).toBe("2027-01-01"); // 지난 달 → 내년, 2027-01-01 은 금요일
    expect(monthCheckIn(2, "2026-12-02")).toBe("2027-02-05"); // 28일 달
    expect(monthCheckIn(4, "2026-12-02")).toBe("2027-04-02"); // 30일 달
    expect(monthCheckIn(12, "2026-12-20")).toBe("2027-01-01"); // 12-04 는 지남 → 12-27 이후 첫 금요일 → 해 넘김
    expect(monthCheckIn(1, "2026-01-31")).toBe("2026-02-13"); // 31일 달 끝 → 다음 달로 넘김
  });

  it("월말·연말 넘김: 2026-12-30 + 2박 → 2027-01-01", () => {
    expect(fixStayPair("2026-12-30", null, 2)).toEqual({ checkIn: "2026-12-30", checkOut: "2027-01-01", nights: 2 });
    expect(fixStayPair("2027-02-27", null, 2)?.checkOut).toBe("2027-03-01");
    expect(fixStayPair("2026-04-30", null, 1)?.checkOut).toBe("2026-05-01");
    expect(fixStayPair("2026-01-31", null, 1)?.checkOut).toBe("2026-02-01");
  });

  it("뒤집힌·같은 체크아웃은 내보내지 않는다 (최소 1박)", () => {
    expect(fixStayPair("2026-12-04", "2026-12-03")).toEqual({ checkIn: "2026-12-04", checkOut: "2026-12-05", nights: 1 });
    expect(fixStayPair("2026-12-04", "2026-12-04")?.checkOut).toBe("2026-12-05");
    expect(fixStayPair("2026-12-04", "2026-12-07")?.nights).toBe(3);
  });

  it("지난 날짜: 문장 날짜가 지났으면 내년, AI의 지난 체크인은 버린다", () => {
    expect(datesFromText("11월 5일 2박", "2026-12-02")?.checkIn).toBe("2027-11-05");
    expect(datesFromText("2월 30일", "2026-12-02")).toBeNull();
    expect(resolveStayDates("오사카 가고 싶어", "2026-12-02", { checkIn: "2026-11-20", checkOut: "2026-11-22" })).toBeNull();
    const r = resolveStayDates("오사카", "2026-12-02", { checkIn: "2026-12-10", checkOut: "2026-12-09" });
    expect(r && nightsBetween(r.checkIn, r.checkOut)).toBe(1);
  });
});

// ---------- A-2 모니터 모드 ----------
const req = (h: Record<string, string> = {}) => new Request("http://localhost/api/hotels", { method: "POST", headers: h });

describe("A-2 점검용 테스트 모드", () => {
  it("토큰이 16자 이상이고 헤더가 같을 때만 켜진다", () => {
    expect(isMonitorReq(req({ [MONITOR_HEADER]: TOKEN }), TOKEN)).toBe(true);
    expect(isMonitorReq(req({ [MONITOR_HEADER]: `${TOKEN}x` }), TOKEN)).toBe(false);
    expect(isMonitorReq(req(), TOKEN)).toBe(false);
    expect(isMonitorReq(req({ [MONITOR_HEADER]: "short" }), "short")).toBe(false);
    expect(isMonitorReq(req({ [MONITOR_HEADER]: TOKEN }), undefined)).toBe(false);
  });

  it("모니터 3번: 유료 호출 0번, 유료 횟수 +0, monitor_run +3, 저장분 없으면 '캐시 없음'", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("MONITOR_TOKEN", TOKEN);
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${u}${init?.body ? ` ${init.body}` : ""}`);
      if (String(u).includes("serpapi")) return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
      return new Response("[]", { status: 200 });
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 3; i++) {
      const res = await serpSearch(req({ [MONITOR_HEADER]: TOKEN }), { engine: "google_hotels", q: "monitor-only-test" }, (j) => j, undefined, {
        durable: { table: "stay_search_cache", maxAgeSec: 3 * 3600, kind: "list" },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).note).toBe("캐시 없음");
    }
    await new Promise((r) => setTimeout(r, 30));
    expect(calls.filter((c) => c.includes("serpapi"))).toHaveLength(0);
    expect(calls.filter((c) => c.includes("increment_daily_api_usage"))).toHaveLength(0);
    expect(calls.filter((c) => c.includes("increment_site_stat") && c.includes("monitor_run"))).toHaveLength(3);
    expect(calls.filter((c) => c.includes("increment_site_stat") && !c.includes("monitor_run"))).toHaveLength(0);
  });

  it("토큰 없는 보통 요청은 예전처럼 유료 조회를 한다", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("MONITOR_TOKEN", TOKEN);
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const res = await serpSearch(req(), { engine: "google_hotels", q: "normal-after-monitor" }, (j) => j);
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(f).toHaveBeenCalledTimes(1);
  });
});

// ---------- B-3 출처별 집계 ----------
describe("B-3 유료 호출 출처", () => {
  it.each(["guest", "manual_refresh", "batch"] as const)("%s 는 출처별 함수로 센다", async (src) => {
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    const bodies: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      bodies.push(`${u} ${init?.body ?? ""}`);
      return new Response("7", { status: 200 });
    }));
    expect(await countPaidCall("google_hotels", src)).toBe(7);
    const usage = bodies.find((b) => b.includes("increment_daily_api_usage_src"));
    expect(usage).toContain(`"src":"${src}"`);
    const metric = { guest: "guest_paid", manual_refresh: "refresh_paid", batch: "auto_paid" }[src];
    await new Promise((r) => setTimeout(r, 30));
    expect(bodies.some((b) => b.includes("increment_site_stat") && b.includes(metric))).toBe(true);
  });

  it("SQL 실행 전(출처별 함수 404)에는 예전 함수로 전체 횟수만 올린다", async () => {
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (u: string) => (String(u).includes("_src") ? new Response("", { status: 404 }) : new Response("3", { status: 200 }))));
    expect(await countPaidCall("google_hotels", "guest")).toBe(3);
  });
});

// ---------- B-4 · B-5 오래가는 캐시 ----------
describe("B-4·B-5 같은 조건 재사용", () => {
  it("숙소: 3시간 안 저장분이 있으면 유료 호출 없이 HIT-DB", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      seen.push(String(u));
      if (String(u).includes("stay_search_cache")) {
        expect(String(u)).toContain("checked_at=gte.");
        return new Response(JSON.stringify([{ data: { saved: 1 }, checked_at: new Date().toISOString() }]), { status: 200 });
      }
      return new Response(JSON.stringify({ paid: 1 }), { status: 200 });
    }));
    const res = await serpSearch(req(), { engine: "google_hotels", q: "durable-hit-test" }, (j) => j, undefined, {
      durable: { table: "stay_search_cache", maxAgeSec: 3 * 3600, kind: "list" },
    });
    expect(res.headers.get("x-cache")).toBe("HIT-DB");
    expect(await res.json()).toEqual({ saved: 1 });
    expect(seen.some((u) => u.includes("serpapi"))).toBe(false);
  });

  it("항공: 같은 조건 두 번째는 캐시(유료 1번), 저장분에 저장 시각이 함께 있다", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    const f = vi.fn(async () => new Response(JSON.stringify({ best_flights: [] }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const shape = (j: Record<string, unknown>) => ({ ...j, checkedAt: Date.now() });
    const p = { engine: "google_flights", departure_id: "ICN", arrival_id: "KIX", outbound_date: "2026-12-18", type: "2" };
    const a = await serpSearch(req(), p, shape, undefined, { ttlSec: flightCacheSec() });
    const b = await serpSearch(req(), { ...p }, shape, undefined, { ttlSec: flightCacheSec() });
    expect(a.headers.get("x-cache")).toBe("MISS");
    expect(b.headers.get("x-cache")).toBe("HIT");
    expect((await b.json()).checkedAt).toBe((await a.json()).checkedAt);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("항공 저장 시간: 기본 6시간, 6~12 사이만 바꿀 수 있다", () => {
    expect(flightCacheSec(undefined)).toBe(6 * 3600);
    expect(flightCacheSec("9")).toBe(9 * 3600);
    expect(flightCacheSec("24")).toBe(6 * 3600);
  });
});

// ---------- B-7 배치 ----------
describe("B-7 홈 정기 갱신 관찰 날짜", () => {
  const now = Date.parse("2026-12-02T03:00:00Z"); // 한국 12:00
  it("2~4주 안 금요일 2박 3개 (매일 같은 묶음)", () => {
    expect(observationDates(now, 3)).toEqual(["2026-12-18", "2026-12-25", "2027-01-01"]);
    expect(observationDates(now + 3_600_000, 3)).toEqual(observationDates(now, 3));
  });
  it("[2026-12-07] 기본은 한국 01:00~04:00 만 쉬고 04:00 부터 새벽 갱신을 돌린다 (BATCH_QUIET_HOURS 로 바꿈)", () => {
    expect(inQuietHours(Date.parse("2026-12-02T13:30:00Z"), "")).toBe(false); // 22:30
    expect(inQuietHours(Date.parse("2026-12-02T17:30:00Z"), "")).toBe(true); // 02:30
    expect(inQuietHours(Date.parse("2026-12-02T19:00:00Z"), "")).toBe(false); // 04:00
    expect(inQuietHours(Date.parse("2026-12-02T21:59:00Z"), "")).toBe(false); // 06:59
    expect(inQuietHours(now, "")).toBe(false);
    expect(inQuietHours(Date.parse("2026-12-02T13:30:00Z"), "22-7")).toBe(true); // 예전 설정
    expect(inQuietHours(Date.parse("2026-12-02T17:30:00Z"), "off")).toBe(false);
  });
  it("오늘 받은 (도시, 날짜)와 1시간 안에 받은 도시는 빼고, 도시마다 하나씩", () => {
    const names = { osaka: "오사카", tokyo: "도쿄", fukuoka: "후쿠오카" };
    const logs = [
      { city_key: "osaka", check_in: "2026-12-18", run_day: "2026-12-02", run_at: new Date(now - 2 * CITY_LOCK_MS).toISOString() },
      { city_key: "tokyo", check_in: "2026-12-18", run_day: "2026-12-02", run_at: new Date(now - 10 * 60_000).toISOString() },
    ];
    const plan = planBatch(["osaka", "tokyo", "fukuoka"], names, 0, logs, now);
    // [2026-12-07] 홈 검색 칸 기본 조건(3주 뒤 2박)이 맨 앞이고, 그 조건만 추천 상위 확인가까지 받는다
    expect(plan.map((p) => `${p.q} ${p.checkIn}`)).toEqual(["오사카 2026-12-23", "후쿠오카 2026-12-23"]);
    expect(plan.every((p) => p.verify === true)).toBe(true);
    const later = planBatch(["osaka", "tokyo", "fukuoka"], names, 0, [...logs, { city_key: "osaka", check_in: "2026-12-23", run_day: "2026-12-02", run_at: new Date(now - 2 * CITY_LOCK_MS).toISOString() }, { city_key: "fukuoka", check_in: "2026-12-23", run_day: "2026-12-02", run_at: new Date(now - 2 * CITY_LOCK_MS).toISOString() }], now);
    expect(later.map((p) => `${p.q} ${p.checkIn} ${p.verify ? "v" : "-"}`)).toEqual(["후쿠오카 2026-12-18 -", "오사카 2026-12-25 -"]);
    expect(plan.every((p) => nightsBetween(p.checkIn, p.checkOut) === 2)).toBe(true);
  });
});

// ---------- C-8 추천 상위 3곳 ----------
const item = (o: Partial<RankItem> & { token: string }): RankItem => ({
  name: o.token, total: 0, verified: false, none: false, stationMin: null, station: "", stars: 0, rating: 0, reviews: 0, amenities: "", seller: "", ...o,
});

describe("C-8 추천 순서는 코드가 정한다", () => {
  const items = [
    item({ token: "a", total: 280_000, stationMin: 12, rating: 4.5 }),
    item({ token: "b", total: 250_000, stationMin: 3, rating: 4.1 }),
    item({ token: "c", total: 260_000, stationMin: 3, rating: 4.6, verified: true, none: true }), // 예약처 0곳 확인 → 빠짐
    item({ token: "d", total: 320_000, stationMin: 1, rating: 4.9 }), // 예산 넘음
    item({ token: "e", total: 0, stationMin: 2 }), // 총액 모름
    item({ token: "f", total: 290_000, stationMin: 5, rating: 4.0 }),
  ];
  it("같은 목록·조건 5번 → 같은 3곳·같은 순서", () => {
    const runs = Array.from({ length: 5 }, () => rankStays([...items], { budget: 300_000, taste: "역 가까운 곳" }).order.map((i) => items[i].token));
    for (const r of runs) expect(r).toEqual(["b", "f", "a"]);
  });
  it("확인 결과 예약처 0곳은 빼고, 예산 안 개수를 센다", () => {
    const r = rankStays(items, { budget: 300_000, taste: "" });
    expect(r.order.map((i) => items[i].token)).not.toContain("c");
    expect(r.fit).toBe(3);
    expect(r.over).toBe(false);
  });
  it("역 거리 글 → 분", () => {
    expect(stationMinutes("난바역까지 도보 5분")).toBe(5);
    expect(stationMinutes("직선 1.2km")).toBe(15);
    expect(stationMinutes("직선 300m")).toBe(4);
    expect(stationMinutes("")).toBeNull();
  });
});

// ---------- C-9 확인 시각 ----------
describe("C-9 확인 시각 표기 (24시간)", () => {
  const now = Date.parse("2026-12-02T05:15:00Z"); // 한국 14:15
  it("1시간 안 N분 전, 1~23시간 N시간 전, 24시간 넘으면 날짜만", () => {
    expect(checkedText(now - 20 * 60_000, now)).toBe("20분 전 확인");
    expect(checkedText(now - 3 * 3_600_000, now)).toContain("3시간 전 확인");
    expect(checkedText(now - 3 * 3_600_000, now)).toContain("12월 2일 11:15");
    expect(checkedText(now - 30 * 3_600_000, now)).toBe("12월 1일 08:15 확인");
  });
  it("'다시 확인하기'는 6시간 넘은 값에만", () => {
    expect(needsRecheck(now - 5 * 3_600_000, now)).toBe(false);
    expect(needsRecheck(now - 7 * 3_600_000, now)).toBe(true);
  });
});

// ---------- D-12 도시 키 ----------
describe("D-12 place 는 영어 소문자 도시 키", () => {
  it("한글·별칭 → 같은 키, 호텔 이름·모르는 값 → 빈 값", () => {
    expect(knownCityKey("오사카")).toBe("osaka");
    expect(knownCityKey("오사카부")).toBe("osaka");
    expect(knownCityKey("Osaka")).toBe("osaka");
    expect(knownCityKey("컴포트호텔 히가시 칸다")).toBe("");
    expect(knownCityKey(null)).toBe("");
  });
  it("읽을 때는 예전 별칭까지 함께 본다", () => {
    const v = placeVariants("osaka");
    for (const k of ["osaka", "오사카", "오사카부"]) expect(v).toContain(k);
  });
  it("같은 도시는 같은 검색어로 (캐시 키가 갈리지 않게)", () => {
    expect(canonicalCityQuery("오사카부")).toBe(canonicalCityQuery("오사카"));
  });
});
