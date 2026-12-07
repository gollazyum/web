import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { serpSearch, travelKey } from "@/lib/serpapi";
import { flightFallbackParams, mergeFlightResults, primaryParams } from "@/lib/flight-fallback";
import { flightAirports } from "@/lib/airports";
import { verifiedRow } from "@/lib/price-history-rows";
import { sellerRows, type HotelSource } from "@/lib/hotels";
import { pickLast } from "@/lib/last-checked";
import { dealPctFor } from "@/lib/deal-pct";
import { searchErrorMessage } from "@/lib/search-error";
import { topForVerify } from "@/lib/home-batch";
import type { FlightOption, FlightResults } from "@/lib/flights";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const req = (h: Record<string, string> = {}) => new Request("https://x.test/api", { method: "POST", headers: { "x-forwarded-for": `ip-${Math.random()}`, ...h } });
const opt = (price: number, no = `KE${price}`): FlightOption => ({ price, airlines: ["대한항공"], logo: "", departTime: "2026-12-23 09:00", arriveTime: "2026-12-23 11:00", fromId: "ICN", toId: "NRT", minutes: 120, stops: [], segments: [{ airline: "대한항공", flightNo: no, plane: "", fromId: "ICN", fromName: "", toId: "NRT", toName: "", departTime: "2026-12-23 09:00", arriveTime: "2026-12-23 11:00", minutes: 120 }], layovers: [] });
const flightShape = (j: Record<string, unknown>): FlightResults => ({ options: ((j.best_flights as number[] | undefined) ?? []).map((p) => opt(p)), lowest: null, level: null, typical: null, checkedAt: 1 });
const P = { engine: "google_flights", departure_id: "ICN,GMP", arrival_id: "KIX,ITM", outbound_date: "2026-12-23", type: "2", adults: "1", currency: "KRW", hl: "ko", gl: "kr" };

// ---------- 작업 1 항공 ----------
describe("작업 1: 항공 '모든 공항'·단일 공항 빈 결과", () => {
  it("도시 전체 검색에서 국제선이 거의 없는 공항(UKB)을 빼고 보낸다 (KIX,ITM,UKB → 0편이던 원인)", () => {
    expect(flightAirports(["KIX", "ITM", "UKB"])).toEqual(["KIX", "ITM"]);
    expect(flightAirports(["NRT", "HND"])).toEqual(["NRT", "HND"]);
    expect(flightAirports(["UKB"])).toEqual(["UKB"]);
  });

  it("빈 결과면 대표 공항끼리 다시 찾는 조건, 단일 공항끼리는 다시 찾지 않는다", () => {
    expect(primaryParams(P)).toMatchObject({ departure_id: "ICN", arrival_id: "KIX" });
    expect(primaryParams({ ...P, departure_id: "ICN", arrival_id: "KIX" })).toBeNull();
  });

  it("같은 노선 개별 공항 저장분 키: 원래 조건은 빼고, 도시 전체·개별 공항 조합", () => {
    const list = flightFallbackParams({ ...P, arrival_id: "NRT,HND" }).map((p) => `${p.departure_id}>${p.arrival_id}`);
    expect(list).toContain("ICN,GMP>NRT");
    expect(list).toContain("ICN,GMP>HND");
    expect(list).toContain("ICN>NRT");
    expect(list).not.toContain("ICN,GMP>NRT,HND");
  });

  it("저장분 합치기: 같은 편은 한 번, 싼 순, 기준 시각은 가장 오래된 저장분", () => {
    const m = mergeFlightResults([
      { data: { options: [opt(300), opt(200)], lowest: 200, level: null, typical: null, checkedAt: 2000 }, at: 2000 },
      { data: { options: [opt(200), opt(250)], lowest: 200, level: null, typical: null, checkedAt: 1000 }, at: 1000 },
    ]);
    expect(m?.options.map((o) => o.price)).toEqual([200, 250, 300]);
    expect(m?.checkedAt).toBe(1000);
    expect(mergeFlightResults([{ data: { options: [], lowest: null, level: null, typical: null }, at: 1 }])).toBeNull();
  });

  it("0편 응답은 저장하지 않고, 대표 공항 재검색도 비고 저장분도 없으면 424 '일시적으로 못 불러옴'", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (String(u).includes("serpapi")) return new Response(JSON.stringify({ error: "Google Flights hasn't returned any results for this query." }), { status: 200 });
      return new Response("[]", { status: 200 });
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await serpSearch(req(), P, flightShape, undefined, {
      durable: { table: "flight_search_cache", maxAgeSec: 6 * 3600, kind: "search" },
      isEmpty: (d) => !d.options.length,
      retryEmpty: primaryParams(P),
      fallbackKeys: flightFallbackParams(P).map(travelKey),
      mergeFallback: mergeFlightResults,
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(res.status).toBe(424);
    expect((await res.json()).error).toBe("temporarily_unavailable");
    expect(calls.filter((c) => c.includes("serpapi"))).toHaveLength(2); // 원래 + 대표 공항 1번
    expect(calls.some((c) => c.startsWith("POST") && (c.includes("flight_search_cache") || c.includes("put_search_cache")))).toBe(false); // 빈 결과 저장 안 함
    expect(searchErrorMessage(424)).toContain("일시적으로 항공편을 불러오지 못했어요");
  });

  it("빈 결과인데 같은 노선 개별 공항 저장분이 있으면 그 값을 기준 시각과 함께 (saved)", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    const nrt = travelKey({ ...P, arrival_id: "KIX" });
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = decodeURIComponent(String(u));
      if (url.includes("serpapi")) return new Response(JSON.stringify({ error: "Google Flights hasn't returned any results for this query." }), { status: 200 });
      if (url.includes("cache_key=in.(")) return new Response(JSON.stringify([{ cache_key: nrt, data: { options: [opt(150_000)], lowest: 150_000, level: null, typical: null, checkedAt: 1234 }, checked_at: new Date().toISOString() }]), { status: 200 });
      return new Response("[]", { status: 200 });
    }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await serpSearch(req(), P, flightShape, undefined, {
      durable: { table: "flight_search_cache", maxAgeSec: 6 * 3600, kind: "search" },
      isEmpty: (d) => !d.options.length,
      fallbackKeys: flightFallbackParams(P).map(travelKey),
      mergeFallback: mergeFlightResults,
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(res.headers.get("x-cache")).toBe("SAVED");
    expect(body.saved).toBe(true);
    expect(body.options[0].price).toBe(150_000);
    expect(body.checkedAt).toBe(1234);
  });
});

// ---------- 작업 2 숙소 확인가 ----------
const src = (name: string, total: number | null, extra: Partial<HotelSource> = {}): HotelSource => ({ name, logo: "", perNight: total ? total / 2 : 50_000, total, link: "", official: false, ...extra });
const ctx = { checkIn: "2026-12-23", checkOut: "2026-12-25", adults: 2, childAges: [] as number[] };

describe("작업 2: 화면 확인가 = DB 저장값", () => {
  // 류메이칸 도쿄 사례: 링크를 만들 수 없는 공식 사이트가 더 싸게 왔을 때, 화면은 부킹닷컴을 보여 주고 DB 는 공식 사이트 값을 저장했다
  const sources = [
    src("HOTEL RYUMEIKAN TOKYO", 639_208, { official: true, link: "https://www.google.com/travel/clk?x=1" }),
    src("Booking.com", 744_694, { freeCancel: true }),
    src("Agoda", 760_000),
  ];
  it("DB 최저가·예약처는 화면 예약처 표(sellerRows) 첫 줄과 같다", () => {
    const screen = sellerRows(sources, 2, "류메이칸 도쿄", { q: "류메이칸 도쿄", ...ctx });
    const row = verifiedRow("tok", "류메이칸 도쿄", sources, ctx, Date.parse("2026-12-07T03:00:00Z"), Date.parse("2026-12-07T03:00:00Z"));
    expect(screen[0].name).toBe("Booking.com");
    expect(row?.total_krw).toBe(screen[0].cost);
    expect(row?.total_krw).toBe(744_694);
    expect(row?.best_vendor).toBe("Booking.com");
    expect(row?.is_refundable).toBe(true);
    expect(row?.second_total_krw).toBe(760_000);
    expect(row?.seller_count).toBe(screen.length);
    expect(row?.checked_at).toBe("2026-12-07T03:00:00.000Z");
  });

  it("공식 사이트가 화면에 보이는(직링크가 있는) 경우는 '호텔 공식 사이트'로 저장해 다시 읽어도 같은 예약처", () => {
    const s = [src("Ryumeikan", 600_000, { official: true, link: "https://www.ryumeikan.co.jp/book" }), src("Agoda", 700_000)];
    const row = verifiedRow("tok", "류메이칸", s, ctx);
    expect(row?.best_vendor).toBe("호텔 공식 사이트");
    expect(row?.total_krw).toBe(600_000);
  });

  it("DB 값을 다시 읽을 때 예약처·무료 취소·두 번째로 싼 곳과의 차액·예약처 수가 유지된다", () => {
    const [x] = pickLast([{ property_token: "tok", total_krw: 744_694, nightly_krw: 372_347, best_vendor: "Booking.com", updated_at: "2026-12-07T03:00:05Z", checked_at: "2026-12-07T03:00:00Z", second_total_krw: 760_000, seller_count: 3, any_free_cancel: true }], 2);
    expect(x).toEqual({ token: "tok", total: 744_694, vendor: "Booking.com", at: Date.parse("2026-12-07T03:00:00Z"), save: 15_306, fc: true, count: 3 });
    // 새 칸이 없는 옛 줄은 금액·예약처만
    const [old] = pickLast([{ property_token: "tok", total_krw: 639_208, nightly_krw: 1, best_vendor: "Booking.com", updated_at: "2026-12-07T03:00:05Z" }], 2);
    expect(old).toEqual({ token: "tok", total: 639_208, vendor: "Booking.com", at: Date.parse("2026-12-07T03:00:05Z") });
  });

  it("'평소보다 N%↓'는 지금 보이는 확정 금액으로 다시 낸다 (금액이 바뀌면 비율도 바뀐다)", () => {
    const deal = "평소보다 34% 저렴";
    // 목록 예상 660,000원이 34% 싼 값 → 평소 1,000,000원
    expect(dealPctFor(deal, 660_000, 660_000)).toBe(34);
    expect(dealPctFor(deal, 660_000, 744_694)).toBe(26);
    expect(dealPctFor(deal, 660_000, 639_208)).toBe(36);
    expect(dealPctFor(deal, 660_000, 1_050_000)).toBeNull();
    expect(dealPctFor("", 660_000, 600_000)).toBeNull();
  });
});

// ---------- 작업 3 단일 기준 ----------
describe("작업 3: 같은 검색 5번 → 같은 결과 (Supabase 저장분 한 곳)", () => {
  it("저장분이 있으면 5번 모두 같은 값, 유료 호출 0번, 서버 메모리를 쓰지 않는다", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    let n = 51;
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      calls.push(String(u));
      if (String(u).includes("serpapi")) return new Response(JSON.stringify({ n: 999 }), { status: 200 });
      return new Response(JSON.stringify([{ data: { count: n, low: 908_222 }, checked_at: new Date().toISOString() }]), { status: 200 });
    }));
    const outs: unknown[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await serpSearch(req(), { engine: "google_hotels", q: "도쿄", check_in_date: "2026-12-23" }, (j) => j, undefined, { durable: { table: "stay_search_cache", maxAgeSec: 3 * 3600, kind: "list" } });
      expect(res.headers.get("x-cache")).toBe("HIT-DB");
      outs.push(await res.json());
    }
    expect(new Set(outs.map((o) => JSON.stringify(o))).size).toBe(1);
    expect(calls.filter((c) => c.includes("serpapi"))).toHaveLength(0);
    // DB 값이 바뀌면 다음 요청은 바로 그 값 (인스턴스 메모리에 옛 값이 남지 않는다)
    n = 47;
    const res = await serpSearch(req(), { engine: "google_hotels", q: "도쿄", check_in_date: "2026-12-23" }, (j) => j, undefined, { durable: { table: "stay_search_cache", maxAgeSec: 3 * 3600, kind: "list" } });
    expect((await res.json()).count).toBe(47);
  });

  it("새로 받은 값은 받은 시각(checked_at)과 함께 '옛 값 덮어쓰기 방지' 함수로 저장한다", async () => {
    vi.stubEnv("SERPAPI_API_KEY", "k");
    vi.stubEnv("SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
    const posts: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      if (init?.method === "POST") posts.push(`${u} ${init.body}`);
      if (String(u).includes("serpapi")) return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
      return new Response("[]", { status: 200 });
    }));
    vi.spyOn(console, "info").mockImplementation(() => {});
    await serpSearch(req(), { engine: "google_hotels", q: "오사카-new" }, (j) => j, undefined, { durable: { table: "stay_search_cache", maxAgeSec: 3 * 3600, kind: "list" } });
    await new Promise((r) => setTimeout(r, 20));
    const put = posts.find((p) => p.includes("rpc/put_search_cache"));
    expect(put).toContain('"p_table":"stay_search_cache"');
    expect(put).toContain('"p_checked_at":"');
  });
});

// ---------- 작업 4 배치 ----------
describe("작업 4: 새벽 배치가 확인가를 받을 추천 상위 숙소", () => {
  it("/chat 추천과 같은 순서(예산·취향 없음)로 상위 3곳", () => {
    const h = (token: string, total: number, rating = 4) => ({ token, name: token, image: "", images: [], kind: "호텔", amenities: [], deal: "", gps: null, stars: 3, rating, reviews: 10, perNight: total / 2, total, priceSource: null, sources: [] });
    expect(topForVerify([h("c", 300_000), h("a", 200_000), h("b", 250_000), h("d", 400_000)], 2).map((x) => x.token)).toEqual(["a", "b", "c"]);
  });
});
