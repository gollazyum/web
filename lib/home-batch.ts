import "server-only";
import { POST as hotelsPost } from "@/app/api/hotels/route";
import { HOME_PLACES } from "./home-places";
import { cityKey } from "./city-key";
import { batchCities, batchDailyCap, batchMaxCalls, inQuietHours, OBS_NIGHTS, planBatch, type BatchCond, type RunLog } from "./home-batch-plan";
import { dailyCap, paidCountToday, usageDate } from "./paid-usage";
import { popularCity } from "./popular-stay-cities";
import { sb } from "./supabase-server";
import { countStat } from "./site-stats";

// 홈 관심 여행지 정기 갱신 (가격 지킴이 크론이 15분마다 부를 때 남은 시간에 한 번).
// 화면 검색(/api/hotels)과 똑같은 검색을 서버 안에서 불러 같은 저장분을 채운다 → 손님이 같은 조건으로 찾으면 유료 조회 0번,
// 홈 카드 가격(app/api/home/cities)도 그 기록을 읽는다. 기존 DB 가격 행은 고치거나 지우지 않는다 (새 기록만 쌓인다).
// - 2026-12-02: 고정 관찰 날짜 묶음(lib/home-batch-plan.ts observationDates) × 도시마다 하루 1번만. 한국 22:00~07:00 은 쉬고,
//   같은 도시는 1시간 안에 두 번 받지 않는다 (batch_run_log 표로 지킨다. 표가 없으면 배치를 돌리지 않는다)
// - 저장된 결과가 오늘 받은 것이면 유료 호출 없이 지나가고, 어제 이전 것이면 새로 받아 오늘 기록을 남긴다
// - 한 번 실행에 최대 BATCH_MAX_PAID_CALLS(기본 4), 하루 최대 BATCH_DAILY_PAID_CAP(기본 36)번. 전체 하루 상한(PAID_CHECK_DAILY_CAP)도 지킨다
// - 손님 직접 검색은 이 한도와 상관없이 늘 된다 (배치만 멈춘다)
// - 유료 호출 횟수는 실제 호출하는 곳(lib/serpapi.ts)이 daily_api_usage.paid_check_count 에 1번씩 올린다
const POPULAR_CALLS = 4; // 인기 도시 첫 검색: 기본 + 4·5성 + 다음 두 쪽
const OTHER_CALLS = 2;

export type BatchOut = { calls: number; rows: number; done: number; skipped: number; stop?: string };

async function batchUsedToday(): Promise<number> {
  const rows = await sb<{ n: number }[]>(`site_daily_stats?day=eq.${usageDate()}&metric=eq.batch_paid&select=n&limit=1`);
  return rows?.[0]?.n ?? 0;
}

// 오늘·최근 1시간 배치 기록 (supabase/part1-2026-12-02.sql batch_run_log). 표가 없으면 던진다 → 배치를 돌리지 않는다 (하루 1번을 지킬 수 없어서)
async function runLogs(): Promise<RunLog[]> {
  const since = new Date(Date.now() - 26 * 3_600_000).toISOString();
  return (await sb<RunLog[]>(`batch_run_log?select=city_key,check_in,run_day,run_at&run_at=gte.${encodeURIComponent(since)}&limit=500`)) ?? [];
}

async function logRun(city: string, c: BatchCond, calls: number): Promise<void> {
  await sb("batch_run_log", { method: "POST", body: { city_key: city, check_in: c.checkIn, nights: OBS_NIGHTS, adults: c.adults, run_day: usageDate(), paid_calls: calls }, prefer: "return=minimal" }).catch((e) => console.error("[home-batch] log", e instanceof Error ? e.message : e));
}

// 화면 검색과 같은 길로 한 번 (저장분이 있으면 HIT: 유료 0번)
async function searchOnceLikeUser(c: BatchCond, fresh = false): Promise<{ hit: boolean; rows: number; ok: boolean; today: boolean }> {
  const req = new Request("https://batch.local/api/hotels", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "batch", "x-batch-run": process.env.CRON_SECRET ?? "" },
    body: JSON.stringify({ q: c.q, checkIn: c.checkIn, checkOut: c.checkOut, adults: c.adults, ...(fresh ? { fresh: true } : {}) }),
  });
  const res = await hotelsPost(req);
  if (!res.ok) return { hit: false, rows: 0, ok: false, today: false };
  const hit = (res.headers.get("x-cache") ?? "").startsWith("HIT");
  const data = (await res.json().catch(() => null)) as { options?: unknown[]; at?: number } | null;
  // 저장분이 오늘(한국) 받은 것인지: 오늘 것이면 가격 기록도 이미 오늘 쌓였다
  const today = typeof data?.at === "number" && usageDate(data.at) === usageDate();
  return { hit, rows: hit ? 0 : (data?.options?.length ?? 0), ok: true, today };
}

export async function runHomeBatch(slot: number, timeLeftMs: () => number): Promise<BatchOut> {
  const out: BatchOut = { calls: 0, rows: 0, done: 0, skipped: 0 };
  const day = batchDailyCap();
  const runMax = batchMaxCalls();
  if (!process.env.SERPAPI_API_KEY || !day || !runMax) return { ...out, stop: "off" };
  let used = await batchUsedToday();
  if (used >= day) return { ...out, stop: "batch_cap" };
  if ((await paidCountToday()) >= dailyCap()) return { ...out, stop: "daily_cap" };
  if (inQuietHours()) return { ...out, stop: "quiet" }; // 한국 22:00~07:00 은 쉰다
  let logs: RunLog[];
  try {
    logs = await runLogs();
  } catch {
    return { ...out, stop: "no_log_table" };
  }
  const cities = batchCities();
  const names = Object.fromEntries(cities.map((k) => [k, HOME_PLACES.find((p) => cityKey(p.name) === k)?.name ?? k]));
  for (const c of planBatch(cities, names, slot, logs)) {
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
      let r = await searchOnceLikeUser(c);
      // 저장분이 어제 이전 것이면 새로 받아 오늘 기록을 남긴다 (같은 숙박일 위에 하루 1번)
      if (r.hit && !r.today) r = await searchOnceLikeUser(c, true);
      if (r.hit) {
        out.skipped++; // 저장된 결과가 살아 있는 조건 (오늘 기록은 손님 검색 등으로 이미 쌓였다)
        await logRun(cityKey(c.q), c, 0);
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
      await logRun(cityKey(c.q), c, cost);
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

