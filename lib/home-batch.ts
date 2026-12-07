import "server-only";
import { POST as hotelsPost } from "@/app/api/hotels/route";
import { HOME_PLACES } from "./home-places";
import { cityKey } from "./city-key";
import { batchCities, batchDailyCap, batchMaxCalls, inQuietHours, OBS_NIGHTS, planBatch, VERIFY_TOP, type BatchCond, type RunLog } from "./home-batch-plan";
import { knownCityKey } from "./city-key";
import { recordPrices } from "./price-history";
import { listRows, verifiedRow } from "./price-history-rows";
import { rankStays, stationMinutes, type RankItem } from "./stay-rank";
import { stationText } from "./stay-reason";
import { stayTotal } from "./trip";
import type { HotelOption, HotelPrices, HotelResults } from "./hotels";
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

// [2026-12-07] 실행 결과: 실제 유료 요청 수 · 실제로 DB 에 저장한 가격 행 수 · 실패 수 · 건너뛴 이유 (크론 기록 cron_run_log 에 남는다)
export type BatchOut = { calls: number; rows: number; verified: number; done: number; skipped: number; failed: number; reasons: string[]; stop?: string; targets?: number; cities?: string[] };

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

const batchHeaders = () => ({ "Content-Type": "application/json", "x-forwarded-for": "batch", "x-batch-run": process.env.CRON_SECRET ?? "" });

// 화면 검색과 같은 길로 한 번 (저장분이 있으면 HIT: 유료 0번)
type ListGot = { hit: boolean; ok: boolean; today: boolean; options: HotelOption[]; status: number };
async function searchOnceLikeUser(c: BatchCond, fresh = false): Promise<ListGot> {
  const req = new Request("https://batch.local/api/hotels", {
    method: "POST",
    headers: batchHeaders(),
    body: JSON.stringify({ q: c.q, checkIn: c.checkIn, checkOut: c.checkOut, adults: c.adults, ...(fresh ? { fresh: true } : {}) }),
  });
  const res = await hotelsPost(req);
  if (!res.ok) return { hit: false, ok: false, today: false, options: [], status: res.status };
  const hit = (res.headers.get("x-cache") ?? "").startsWith("HIT");
  const data = (await res.json().catch(() => null)) as HotelResults | null;
  // 저장분이 오늘(한국) 받은 것인지: 오늘 것이면 가격 기록도 이미 오늘 쌓였다
  const today = typeof data?.at === "number" && usageDate(data.at) === usageDate();
  return { hit, ok: true, today, options: data?.options ?? [], status: res.status };
}

// 숙소 한 곳 예약처 가격 (화면 '가격 확인'과 같은 길)
async function pricesLikeUser(c: BatchCond, h: HotelOption, fresh = false): Promise<{ ok: boolean; hit: boolean; today: boolean; data: HotelPrices | null }> {
  const req = new Request("https://batch.local/api/hotels/prices", {
    method: "POST",
    headers: batchHeaders(),
    body: JSON.stringify({ q: h.name.slice(0, 100), checkIn: c.checkIn, checkOut: c.checkOut, adults: c.adults, token: h.token, place: c.q, ...(fresh ? { fresh: true } : {}) }),
  });
  const res = await hotelsPost(req);
  if (!res.ok) return { ok: false, hit: false, today: false, data: null };
  const hit = (res.headers.get("x-cache") ?? "").startsWith("HIT");
  const data = (await res.json().catch(() => null)) as HotelPrices | null;
  const today = typeof data?.checkedAt === "number" && usageDate(data.checkedAt) === usageDate();
  return { ok: !!data, hit, today, data };
}

// /chat 추천 3곳과 같은 순서(lib/stay-rank.ts, 예산·취향 없음)로 상위 숙소
export function topForVerify(options: HotelOption[], nights: number, n = VERIFY_TOP): HotelOption[] {
  const items: RankItem[] = options.map((h) => {
    const station = stationText(h);
    return { token: h.token, name: h.name, total: Math.round(stayTotal(h, nights)?.value ?? 0), verified: false, none: false, stationMin: station ? stationMinutes(station) : null, station, stars: h.stars ?? 0, rating: h.rating ?? 0, reviews: h.reviews ?? 0, amenities: h.amenities.join(", "), seller: "" };
  });
  return rankStays(items, { budget: 0, taste: "" }).order.slice(0, n).map((i) => options[i]);
}

const ctxOf = (c: BatchCond) => ({ checkIn: c.checkIn, checkOut: c.checkOut, adults: c.adults, childAges: [] as number[] });

export async function runHomeBatch(slot: number, timeLeftMs: () => number): Promise<BatchOut> {
  const out: BatchOut = { calls: 0, rows: 0, verified: 0, done: 0, skipped: 0, failed: 0, reasons: [] };
  const why = (r: string) => {
    if (!out.reasons.includes(r)) out.reasons.push(r);
  };
  const day = batchDailyCap();
  const runMax = batchMaxCalls();
  if (!process.env.SERPAPI_API_KEY) return { ...out, stop: "no_search_key" };
  if (!day || !runMax) return { ...out, stop: "off" };
  if (!process.env.CRON_SECRET) return { ...out, stop: "no_cron_secret" }; // 배치 표시 머리글을 못 붙이면 손님 검색으로 섞인다
  let used = await batchUsedToday();
  if (used >= day) return { ...out, stop: "batch_cap" };
  if ((await paidCountToday()) >= dailyCap()) return { ...out, stop: "daily_cap" };
  if (inQuietHours()) return { ...out, stop: "quiet" }; // 기본 한국 01:00~04:00 만 쉰다 (BATCH_QUIET_HOURS)
  let logs: RunLog[];
  try {
    logs = await runLogs();
  } catch {
    return { ...out, stop: "no_log_table" };
  }
  const cities = batchCities();
  const names = Object.fromEntries(cities.map((k) => [k, HOME_PLACES.find((p) => cityKey(p.name) === k)?.name ?? k]));
  const plan = planBatch(cities, names, slot, logs);
  out.targets = new Set(plan.map((c) => cityKey(c.q))).size; // 이번 실행의 대상 도시 수 (cron_run_log)
  out.cities = [...new Set(plan.map((c) => cityKey(c.q)))].slice(0, 20);
  if (!plan.length) why("all_done_today_or_locked");
  for (const c of plan) {
    const cost = (popularCity(c.q) ? POPULAR_CALLS : OTHER_CALLS) + (c.verify ? VERIFY_TOP : 0);
    if (out.calls + cost > runMax || used + cost > day) {
      out.stop = out.calls + cost > runMax ? "run_max" : "batch_cap";
      break;
    }
    if (timeLeftMs() < 22_000) {
      out.stop = "time";
      break;
    }
    const city = cityKey(c.q);
    const nights = Math.round((Date.parse(c.checkOut) - Date.parse(c.checkIn)) / 86_400_000);
    try {
      let r = await searchOnceLikeUser(c);
      // 저장분이 어제 이전 것이면 새로 받아 오늘 기록을 남긴다 (같은 숙박일 위에 하루 1번)
      let listCalls = 0;
      if (r.hit && !r.today) r = await searchOnceLikeUser(c, true);
      if (!r.ok) {
        out.failed++;
        why(`list_fail_${r.status}`);
        out.calls += cost - (c.verify ? VERIFY_TOP : 0); // 실패해도 시도한 호출은 센다 (보수적으로)
        used += cost - (c.verify ? VERIFY_TOP : 0);
        out.stop = "search_fail";
        break;
      }
      if (r.hit) {
        why("list_saved_today"); // 저장된 결과가 오늘 것 (오늘 기록은 손님 검색 등으로 이미 쌓였다)
      } else {
        listCalls = cost - (c.verify ? VERIFY_TOP : 0);
        // 새로 받은 목록 예상가를 배치가 직접 저장하고 실제 저장 행 수를 센다
        out.rows += await recordPrices(listRows(r.options, { ...ctxOf(c), place: knownCityKey(c.q) || city }));
      }
      let verifyCalls = 0;
      if (c.verify && r.options.length) {
        const top = topForVerify(r.options, nights);
        const got = await Promise.all(
          top.map(async (h) => {
            if (timeLeftMs() < 10_000) return { calls: 0, row: null, fail: false, reason: "time" };
            let p = await pricesLikeUser(c, h);
            let calls = p.hit ? 0 : 1;
            if (p.ok && p.hit && p.today) return { calls, row: null, fail: false, reason: "verified_saved_today" };
            if (p.ok && p.hit) {
              p = await pricesLikeUser(c, h, true);
              calls += 1;
            }
            if (!p.ok || !p.data) return { calls, row: null, fail: true, reason: "verify_fail" };
            const row = verifiedRow(h.token, h.name, p.data.sources, ctxOf(c), Date.now(), p.data.checkedAt);
            return { calls, row: row ? { ...row, place: knownCityKey(c.q) || null } : null, fail: false, reason: row ? "" : "no_allowed_seller" };
          }),
        );
        for (const g of got) {
          verifyCalls += g.calls;
          if (g.fail) out.failed++;
          if (g.reason) why(g.reason);
        }
        const rows = got.map((g) => g.row).filter((x): x is NonNullable<typeof x> => !!x);
        const saved = await recordPrices(rows);
        out.rows += saved;
        out.verified += saved;
      }
      const spent = listCalls + verifyCalls;
      out.calls += spent;
      used += spent;
      if (spent) out.done++;
      else out.skipped++;
      await logRun(city, c, spent);
    } catch (e) {
      console.error("[home-batch]", e instanceof Error ? e.message : e);
      out.failed++;
      out.stop = "error";
      break;
    }
  }
  if (out.calls) countStat("batch_paid", out.calls);
  console.info("[home-batch]", JSON.stringify(out));
  return out;
}
