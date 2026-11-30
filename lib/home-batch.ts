import "server-only";
import { POST as hotelsPost } from "@/app/api/hotels/route";
import { HOME_PLACES } from "./home-places";
import { cityKey } from "./city-key";
import { placeAliases } from "./home-cities";
import { batchCities, batchDailyCap, batchMaxCalls, planBatch, userConds, type BatchCond, type SeenRow } from "./home-batch-plan";
import { dailyCap, paidCountToday, usageDate } from "./paid-usage";
import { popularCity } from "./popular-stay-cities";
import { kstToday } from "./price-history-rows";
import { sb } from "./supabase-server";
import { countStat } from "./site-stats";

// 홈 관심 여행지 정기 갱신 (가격 지킴이 크론이 15분마다 부를 때 남은 시간에 한 번).
// 화면 검색(/api/hotels)과 똑같은 검색을 서버 안에서 불러 같은 저장분을 채운다 → 손님이 같은 조건으로 찾으면 유료 조회 0번,
// 홈 카드 가격(app/api/home/cities)도 그 기록을 읽는다. 기존 DB 가격 행은 고치거나 지우지 않는다 (새 기록만 쌓인다).
// - 같은 조건이 12시간 안에 갱신됐으면(검색 저장분이 살아 있으면) 유료 호출 없이 지나간다
// - 한 번 실행에 최대 BATCH_MAX_PAID_CALLS(기본 4), 하루 최대 BATCH_DAILY_PAID_CAP(기본 24)번. 전체 하루 상한(PAID_CHECK_DAILY_CAP)도 지킨다
// - 손님 직접 검색은 이 한도와 상관없이 늘 된다 (배치만 멈춘다)
// - 유료 호출 횟수는 실제 호출하는 곳(lib/serpapi.ts)이 daily_api_usage.paid_check_count 에 1번씩 올린다
const POPULAR_CALLS = 4; // 인기 도시 첫 검색: 기본 + 4·5성 + 다음 두 쪽
const OTHER_CALLS = 2;

export type BatchOut = { calls: number; rows: number; done: number; skipped: number; stop?: string };

async function batchUsedToday(): Promise<number> {
  const rows = await sb<{ n: number }[]>(`site_daily_stats?day=eq.${usageDate()}&metric=eq.batch_paid&select=n&limit=1`);
  return rows?.[0]?.n ?? 0;
}

// 손님이 최근 찾은 조건 (목록 예상가 기록: 오늘·어제)
async function recentSeen(cities: string[]): Promise<SeenRow[]> {
  const names = cities.map((k) => HOME_PLACES.find((p) => cityKey(p.name) === k)?.name ?? k);
  const inPlaces = `in.(${placeAliases(names).map((p) => `"${p}"`).join(",")})`;
  const yesterday = new Date(Date.parse(`${kstToday()}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const qs = new URLSearchParams({ select: "place,stay_date,nights,adults,updated_at", price_kind: "eq.list", recorded_at: `gte.${yesterday}`, stay_date: `gt.${kstToday()}`, place: inPlaces, order: "updated_at.desc", limit: "3000" });
  return (await sb<SeenRow[]>(`hotel_price_history?${qs}`)) ?? [];
}

// 화면 검색과 같은 길로 한 번 (저장분이 있으면 HIT: 유료 0번)
async function searchOnceLikeUser(c: BatchCond): Promise<{ hit: boolean; rows: number; ok: boolean }> {
  const req = new Request("https://batch.local/api/hotels", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "batch", "x-batch-run": process.env.CRON_SECRET ?? "" },
    body: JSON.stringify({ q: c.q, checkIn: c.checkIn, checkOut: c.checkOut, adults: c.adults }),
  });
  const res = await hotelsPost(req);
  if (!res.ok) return { hit: false, rows: 0, ok: false };
  const hit = res.headers.get("x-cache") === "HIT";
  const data = (await res.json().catch(() => null)) as { options?: unknown[] } | null;
  return { hit, rows: hit ? 0 : (data?.options?.length ?? 0), ok: true };
}

export async function runHomeBatch(slot: number, timeLeftMs: () => number): Promise<BatchOut> {
  const out: BatchOut = { calls: 0, rows: 0, done: 0, skipped: 0 };
  const day = batchDailyCap();
  const runMax = batchMaxCalls();
  if (!process.env.SERPAPI_API_KEY || !day || !runMax) return { ...out, stop: "off" };
  let used = await batchUsedToday();
  if (used >= day) return { ...out, stop: "batch_cap" };
  if ((await paidCountToday()) >= dailyCap()) return { ...out, stop: "daily_cap" };
  const cities = batchCities();
  const names = Object.fromEntries(cities.map((k) => [k, HOME_PLACES.find((p) => cityKey(p.name) === k)?.name ?? k]));
  const user = userConds(await recentSeen(cities).catch(() => []), cities);
  for (const c of planBatch(user, cities, names, slot)) {
    const cost = popularCity(c.q) ? POPULAR_CALLS : OTHER_CALLS;
    if (out.calls + cost > runMax || used + cost > day) {
      out.stop = out.calls + cost > runMax ? "run_max" : "batch_cap";
      break;
    }
    if (timeLeftMs() < 22_000) {
      out.stop = "time";
      break;
    }
    try {
      const r = await searchOnceLikeUser(c);
      if (r.hit) {
        out.skipped++; // 12시간 안에 이미 받은 조건
        continue;
      }
      if (!r.ok) {
        out.stop = "search_fail";
        out.calls += cost; // 실패해도 시도한 호출은 센다 (보수적으로)
        used += cost;
        break;
      }
      out.calls += cost;
      used += cost;
      out.rows += r.rows;
      out.done++;
    } catch (e) {
      console.error("[home-batch]", e instanceof Error ? e.message : e);
      out.stop = "error";
      break;
    }
  }
  if (out.calls) countStat("batch_paid", out.calls);
  console.info("[home-batch]", JSON.stringify({ calls: out.calls, rows: out.rows, done: out.done, skipped: out.skipped, stop: out.stop ?? null }));
  return out;
}

