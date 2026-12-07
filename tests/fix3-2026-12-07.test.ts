import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { readFileSync } from "node:fs";
import { SEARCH_DEADLINE_MS, serpSearch } from "@/lib/serpapi";
import { GET as lows } from "@/app/api/home/lows/route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const req = () => new Request("https://x.test/api", { method: "POST", headers: { "x-forwarded-for": `ip-${Math.random()}` } });
const db = () => {
  vi.stubEnv("SERPAPI_API_KEY", "k");
  vi.stubEnv("SUPABASE_URL", "https://db.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test");
};
// 외부 검색은 신호가 끊을 때까지 응답하지 않는다 (178초 매달림 재현)
const hang = (init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("timeout", "TimeoutError"))));

describe("수정 3/4", () => {
  it("vercel.json 함수 리전이 서울(icn1)", () => {
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).regions).toEqual(["icn1"]);
  });

  it("외부 검색 마감은 20초", () => {
    expect(SEARCH_DEADLINE_MS).toBe(20_000);
  });

  it("외부 응답이 마감까지 안 오면 끊고, 같은 조건 저장분(48시간 안)으로 바로 답한다", async () => {
    db();
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      if (String(u).includes("serpapi")) return hang(init);
      if (String(u).includes("stay_search_cache")) {
        n++;
        // 첫 읽기(3시간 안)는 없음, 실패 뒤 48시간 안 읽기는 있음
        return new Response(n === 1 ? "[]" : JSON.stringify([{ data: { options: [{ token: "a" }], next: null, at: 1 }, checked_at: new Date().toISOString() }]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    const t = Date.now();
    const res = await serpSearch(req(), { engine: "google_hotels", q: "도쿄-timeout" }, (j) => j, undefined, { durable: { table: "stay_search_cache", maxAgeSec: 3 * 3600, kind: "list" }, deadlineMs: 1_200 });
    expect(Date.now() - t).toBeLessThan(3_000);
    expect(res.headers.get("x-cache")).toBe("SAVED");
    expect((await res.json()).saved).toBe(true);
  });

  it("저장분도 없으면 마감 뒤 502 (화면은 다시 시도·예약처 바로가기)", async () => {
    db();
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => (String(u).includes("serpapi") ? hang(init) : new Response("[]", { status: 200 }))));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = Date.now();
    const res = await serpSearch(req(), { engine: "google_flights", departure_id: "ICN", arrival_id: "NRT" }, (j) => j, undefined, { durable: { table: "flight_search_cache", maxAgeSec: 6 * 3600, kind: "search" }, deadlineMs: 1_200 });
    expect(Date.now() - t).toBeLessThan(3_000);
    expect(res.status).toBe(502);
  });

  it("peek: 유료 호출 없이 저장분만, 없으면 404", async () => {
    db();
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      calls.push(String(u));
      return new Response(JSON.stringify([{ data: { options: [1] }, checked_at: new Date().toISOString() }]), { status: 200 });
    }));
    const res = await serpSearch(req(), { engine: "google_flights", departure_id: "ICN", arrival_id: "NRT" }, (j) => j, undefined, { durable: { table: "flight_search_cache", maxAgeSec: 6 * 3600, kind: "search" }, peek: true });
    expect(res.headers.get("x-cache")).toBe("PEEK");
    expect((await res.json()).saved).toBe(true);
    expect(calls.some((c) => c.includes("serpapi"))).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
    const miss = await serpSearch(req(), { engine: "google_flights", departure_id: "ICN", arrival_id: "KIX" }, (j) => j, undefined, { durable: { table: "flight_search_cache", maxAgeSec: 6 * 3600, kind: "search" }, peek: true });
    expect(miss.status).toBe(404);
  });

  it("/api/home/lows 정상 응답은 s-maxage=600, stale-while-revalidate=3600 (오류는 no-store)", async () => {
    db();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
    const ok = await lows();
    expect(ok.headers.get("cache-control")).toBe("public, s-maxage=600, stale-while-revalidate=3600");
    expect(ok.headers.get("vercel-cdn-cache-control")).toBe("max-age=600, stale-while-revalidate=3600");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = await lows();
    expect(bad.headers.get("cache-control")).toBe("no-store");
  });
});
