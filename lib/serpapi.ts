import { countPaidCall, type PaidSource } from "./paid-usage";
import { cached, cacheKey, memoryHit, NoStore, put } from "./search-cache";
import { countStat, isHumanReq, searchMetric } from "./site-stats";
import { isMonitorReq, MONITOR_EMPTY } from "./monitor";
import { durableOn, readDurable, readDurableMany, STALE_FALLBACK_SEC, writeDurable, type DurableTable } from "./durable-cache";
import { callerOf, condHash, emptyOf, recentFailure, targetOf, writePaidLog, type CallerType, type CallStatus, type PaidLogRow } from "./paid-log";

// 검색 API 공통 호출. 서버에서만 쓴다. API 키는 Vercel 환경변수 SERPAPI_API_KEY 에만 둔다.
// 검색 1번마다 요금이 나가서 같은 조건의 성공 응답은 서버 캐시(lib/search-cache.ts)에 저장해 두고 다시 쓰고,
// 한 사람이 너무 자주 찾지 못하게 막는다. 횟수는 서버 인스턴스마다 따로 센다.
//
// 외부 오류는 화면에 원문을 보내지 않는다.
// - 사용량 소진(429 또는 본문에 'run out of searches') → 503 {"error":"quota"}
// - 그 밖의 외부 오류 → 502 {"error":"upstream"}
// 서버 로그에는 원문을 남기되 API 키 값은 지운다.

// 숙소·항공 30분
export const TRAVEL_CACHE_SEC = 30 * 60;
// 비정상 봇 방어용. 손님 한 명이 목록을 내리며 숙소 가격을 여러 곳 확인해도 막히지 않게 넉넉히 둔다 (막히면 저장분으로 답한다)
const LIMIT_PER_WINDOW = 60;
const WINDOW_MS = 10 * 60 * 1000;

const hits = new Map<string, { count: number; reset: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > LIMIT_PER_WINDOW;
}

// 전용 숙소 상세 페이지의 새 가격 조회(저장된 가격이 없을 때만 센다): 한 접속 주소당 하루 70번 (비정상 봇 방어용).
// 저장된 가격을 다시 쓰는 건 세지 않는다. 횟수는 서버 인스턴스마다 따로 센다
export const DETAIL_DAILY_CAP = 70;
const daily = new Map<string, { count: number; day: string }>();

function dailyCapped(key: string, max: number): boolean {
  const day = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10); // 한국 날짜
  const e = daily.get(key);
  if (!e || e.day !== day) {
    if (daily.size > 20_000) daily.clear();
    daily.set(key, { count: 1, day });
    return false;
  }
  e.count += 1;
  return e.count > max;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;

// 외부 검색 한 번(추가·다음 쪽 포함)의 최대 대기 (2026-12-07 수정 3/4). 넘기면 끊고 저장분으로 답한다
export const SEARCH_DEADLINE_MS = 20_000;

export type SearchFailKind = "quota" | "upstream" | "rate_limited" | "cache_miss" | "empty";

// 외부 검색 실패. 화면에는 kind만 간다
export class SearchFail extends Error {
  constructor(readonly kind: SearchFailKind) {
    super(kind);
  }
}

export function failResponse(kind: SearchFailKind): Response {
  if (kind === "quota") return Response.json({ error: "quota" }, { status: 503 });
  if (kind === "rate_limited") return Response.json({ error: "rate_limited" }, { status: 429 });
  if (kind === "cache_miss") return Response.json({ error: "cache_miss" }, { status: 404 });
  // 외부 응답이 비었고 저장분도 없음: '항공편 없음'이 아니라 '일시적으로 불러오지 못함' (화면이 다시 시도·공항 하나씩 선택을 안내한다)
  if (kind === "empty") return Response.json({ error: "temporarily_unavailable" }, { status: 424 });
  return Response.json({ error: "upstream" }, { status: 502 });
}

// 로그에 남기기 전에 키 값을 지운다
export function scrubKey(text: string): string {
  const key = process.env.SERPAPI_API_KEY;
  let out = text.replace(/api_key=[^&\s"']+/gi, "api_key=***");
  if (key) out = out.split(key).join("***");
  return out;
}

const QUOTA_TEXT = /run out of searches/i;

// 외부 응답이 사용량 소진인지
export function isQuota(status: number, body: string): boolean {
  return status === 429 || QUOTA_TEXT.test(body);
}

// 결과가 없는 검색도 error 문구로 오므로 실패로 보지 않고 그대로 넘겨 빈 결과를 만든다
const NO_RESULTS = "hasn't returned any results";

// 검색 한 번. 실패하면 SearchFail을 던진다.
// 외부 유료 검색을 실제로 부르는 곳은 여기 하나뿐이다: 부를 때마다(성공·실패 상관없이 시도 1번) 오늘 유료 호출 횟수를 +1 한다.
// 저장된 응답을 다시 쓰는 경우(캐시)는 여기까지 오지 않아 세지 않는다. 세는 일은 검색과 동시에 해서 기다리는 시간이 늘지 않는다
// 한 요청 안의 유료 호출 기록 묶음 (lib/paid-log.ts). 없으면 호출마다 바로 기록한다
export type PaidCtx = { caller: CallerType; cond: string | null; rows: PaidLogRow[] };

async function call(params: Record<string, string>, key: string, timeoutMs = 25_000, source: PaidSource = "guest", ctx?: PaidCtx): Promise<Record<string, unknown>> {
  const engine = params.engine ?? "";
  const counted = countPaidCall(engine, source);
  const t0 = Date.now();
  let status: CallStatus = "error";
  let err: string | null = null;
  try {
    const json = await callOnce(params, key, engine, timeoutMs);
    status = emptyOf(params, json) ? "empty" : "success";
    return json;
  } catch (e) {
    err = e instanceof SearchFail ? e.kind : "unexpected";
    throw e;
  } finally {
    // 출처·대상·결과 기록 (2026-12-07 수정 2-5). saved_rows 는 serpSearch 가 저장을 마친 뒤 채운다
    const row: PaidLogRow = { caller_type: ctx?.caller ?? callerOf(source), target: targetOf(params), engine, status, saved_rows: null, error: err, cond: ctx?.cond ?? null, ms: Date.now() - t0 };
    if (ctx) ctx.rows.push(row);
    else writePaidLog([row]);
    const n = await counted;
    // 유료 호출 로그 (Vercel 로그에서 같은 조건 반복 호출을 찾을 수 있게). 키는 남기지 않는다
    console.info("[paid-call]", JSON.stringify({ engine, source, caller: row.caller_type, target: row.target, status, today: n, token: params.property_token ? params.property_token.slice(0, 24) : undefined, q: params.property_token ? undefined : params.q, in: params.check_in_date ?? params.outbound_date, out: params.check_out_date ?? params.return_date, adults: params.adults, page: params.next_page_token ? 1 : undefined, cls: params.hotel_class }));
  }
}

async function callOnce(params: Record<string, string>, key: string, engine: string, timeoutMs: number): Promise<Record<string, unknown>> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(`https://serpapi.com/search.json?${new URLSearchParams({ ...params, api_key: key })}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await res.text();
  } catch (e) {
    console.error("[search] fetch", engine, scrubKey(e instanceof Error ? `${e.name}: ${e.message}` : String(e)));
    countStat("search_fail");
    throw new SearchFail("upstream");
  }
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }
  const error = typeof json?.error === "string" ? json.error : "";
  if (isQuota(res.status, error || (json ? "" : text))) {
    console.error("[search] quota", engine, res.status, scrubKey(error || text.slice(0, 300)));
    countStat("search_quota");
    throw new SearchFail("quota");
  }
  if (!json || (!res.ok && !error.includes(NO_RESULTS))) {
    console.error("[search] upstream", engine, res.status, scrubKey(error || text.slice(0, 300)));
    countStat("search_fail");
    throw new SearchFail("upstream");
  }
  return json;
}

// 서버 안 정기 갱신(lib/home-batch.ts)이 부른 검색인지. 관리자 통계(손님 검색 수·인기 도시)에 넣지 않는다
export function isBatchReq(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get("x-batch-run") === secret;
}

function ipOf(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

// 새로 받은 검색 결과를 넘겨받는 곳(가격 기록 등). 여기서 무슨 일이 나도 검색 응답은 그대로 나간다
// onFresh 가 저장한 가격 기록 행 수를 돌려주면(Promise<number>) 그 값을 유료 호출 기록(saved_rows)에 쓴다
function fresh<T>(cb: ((data: T) => unknown) | undefined, data: T): Promise<number | null> {
  if (!cb) return Promise.resolve(null);
  try {
    return Promise.resolve(cb(data))
      .then((n) => (typeof n === "number" ? n : null))
      .catch((e) => {
        console.error("[search] onFresh", e instanceof Error ? e.message : e);
        return null;
      });
  } catch (e) {
    console.error("[search] onFresh", e instanceof Error ? e.message : e);
    return Promise.resolve(null);
  }
}

// 관리자 통계: 화면에서 온 검색 1번 (저장된 결과로 답했으면 hit). 실패한 검색은 세지 않는다.
// 예전 항목(search_stay 등)은 예전과 똑같이 세고, 사람/자동은 새 항목(human_search_* / auto_search)으로 따로 센다
function seen(params: Record<string, string>, hit: boolean, human: boolean) {
  const m = searchMetric(params);
  if (!m) return;
  countStat(m);
  if (!hit) countStat(`${m}_new`);
  countStat(human ? `human_${m}` : "auto_search");
}

// 서버 작업(가격 지킴이 크론 등)에서 검색 한 번. 키가 없으면 SearchFail("upstream")
// source: 크론·정기 갱신은 batch, 손님이 누른 '지금 다시 확인'은 manual_refresh
export function searchOnce(params: Record<string, string>, timeoutMs = 25_000, source: PaidSource = "batch"): Promise<Record<string, unknown>> {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) throw new SearchFail("upstream");
  return call(params, key, timeoutMs, source);
}

// '다시 확인하기' 연타 막기: 같은 접속 주소·같은 조건은 60초에 한 번만 새로 조회한다 (그 안에 또 누르면 저장된 값). 인스턴스마다 따로 센다
export const REFRESH_COOLDOWN_MS = 60_000;
const refreshed = new Map<string, number>();
export function refreshAllowed(key: string, now = Date.now()): boolean {
  const last = refreshed.get(key);
  if (last && now - last < REFRESH_COOLDOWN_MS) return false;
  if (refreshed.size > 5_000) refreshed.clear();
  refreshed.set(key, now);
  return true;
}

// 같은 인스턴스에 같은 조건이 동시에 들어오면(두 탭·빠른 두 번 누름) 유료 검색은 한 번만 하고 결과를 나눠 쓴다.
// 요청 안 중복 방지용일 뿐 결과를 들고 있지 않는다 (끝나면 바로 지운다)
const inflightDb = new Map<string, Promise<unknown>>();
async function once<T>(key: string, run: () => Promise<T>): Promise<{ data: T; shared: boolean }> {
  const going = inflightDb.get(key) as Promise<T> | undefined;
  if (going) return { data: await going, shared: true };
  const p = run();
  inflightDb.set(key, p);
  try {
    return { data: await p, shared: false };
  } finally {
    inflightDb.delete(key);
  }
}

// 저장된 검색 키 (조건만으로 만드는 단순 검색: 항공 등). serpSearch 가 쓰는 키와 같다
export const travelKey = (params: Record<string, string>) => cacheKey("travel", params, null);

// params로 검색하고 shape로 화면용 데이터를 만들어 응답한다.
// extra를 주면 같은 검색을 조건을 바꿔 한 번 더 불러(검색 1번 요금 추가) shape에 같이 넘긴다.
// extra에 함수를 주면 첫 결과를 받은 뒤 그 결과로 다음 검색 조건을 만들어 이어서 부른다 (null이면 안 부름).
// extra 쪽이 실패하면 null로 넘겨 기본 결과만으로 만들고, 이때는 저장하지 않는다.
//
// [2026-12-07 단일 기준] Supabase 가 켜져 있고 durable 을 주면 서버 메모리·Next 캐시를 쓰지 않고 Supabase 저장분(같은 조건의 가장 최근 checked_at 한 줄)만 읽고 쓴다.
// Vercel 인스턴스마다 따로 들고 있던 메모리 캐시 때문에 새로 고침마다 숙소 수·가격이 바뀌던 문제를 없앤다.
// Supabase 가 없을 때(개발·미리보기)만 예전 서버 캐시(lib/search-cache.ts)를 쓴다.
// 횟수 제한은 실제로 검색할 때만 센다
export async function serpSearch<T>(
  req: Request,
  params: Record<string, string>,
  shape: (json: Record<string, unknown>, extra: Record<string, unknown> | null, follow: Record<string, unknown>[]) => T,
  extra?: Record<string, string> | ((json: Record<string, unknown>) => Record<string, string> | null),
  // follow: 받은 쪽에서 다음 쪽 조건을 만들어 followPages쪽(기본 1)까지 이어서 받는다 (인기 도시 숙소 60곳). 다음 쪽이 없으면 멈춘다
  // dailyCap: 새로 검색할 때만 세는 하루 상한 (상세 페이지 가격 조회)
  // keyParams: 저장 키를 만들 조건 (없으면 params). 숙소 한 곳 가격은 숙소 이름(q) 없이 token·날짜·인원만으로 저장해 목록·상세가 같은 저장분을 쓴다
  // durable: 유료 호출 전에 Supabase 에 남긴 같은 조건 결과를 maxAgeSec 안이면 다시 쓴다 (lib/durable-cache.ts)
  // isEmpty: 이 결과를 '빈 결과'로 볼지 (항공). 빈 결과는 저장하지 않고, retryEmpty 조건으로 한 번 더 찾아본 뒤에도 비면 실패로 본다
  // fallbackKeys + mergeFallback: 새로 못 받았을 때 같은 조건 저장분(48시간 안)이 없으면 이 키들의 저장분을 모아 대신 보여 준다
  opts: {
    fresh?: boolean;
    onFresh?: (data: T) => unknown; // 저장한 가격 기록 행 수(Promise<number>)를 돌려주면 유료 호출 기록에 남는다
    ttlSec?: number;
    follow?: (json: Record<string, unknown>) => Record<string, string> | null;
    followPages?: number;
    dailyCap?: { scope: string; max: number };
    keyParams?: Record<string, string>;
    durable?: { table: DurableTable; maxAgeSec: number; kind: string };
    isEmpty?: (data: T) => boolean;
    retryEmpty?: Record<string, string> | null;
    fallbackKeys?: string[];
    mergeFallback?: (list: { data: T; at: number }[]) => T | null;
    // peek: 유료 호출 없이 저장분(같은 조건 48시간 안 → 비슷한 조건)만 바로 돌려준다. 없으면 404 cache_miss (화면이 먼저 그릴 1차 결과)
    peek?: boolean;
    deadlineMs?: number;
  } = {},
): Promise<Response> {
  // 점검용 테스트 모드: 유료 호출 0번, 저장된 값만 (lib/monitor.ts). 키가 없어도 저장분은 읽는다
  const monitor = isMonitorReq(req);
  const key = process.env.SERPAPI_API_KEY;
  if (!key && !monitor) return Response.json({ error: "not_configured" }, { status: 503 });

  const started = Date.now();
  // [2026-12-07 수정 3/4] 외부 조회 전체 마감: 첫 조회부터 20초. 그 뒤의 추가·다음 쪽·재검색은 남은 시간 안에서만 (넘기면 받은 데까지)
  const deadline = started + (opts.deadlineMs ?? SEARCH_DEADLINE_MS);
  const left = () => deadline - Date.now();
  const budget = () => Math.max(1_000, Math.min(25_000, left()));
  const ck = cacheKey("travel", opts.keyParams ?? params, typeof extra === "function" ? "chain" : (extra ?? null), ...(opts.follow ? [`p${(opts.followPages ?? 1) + 1}`] : []));
  // 요청 헤더는 캐시 함수 밖에서 읽는다 (Next 캐시 안에서는 요청 데이터를 못 쓴다)
  const ip = ipOf(req);
  const batch = isBatchReq(req);
  const human = isHumanReq(req);
  // x-cache-only: 저장된 응답만 읽는다 (없으면 cache_miss, 유료 호출 0번). 홈 카드가 검색 화면과 같은 저장분을 읽을 때 쓴다
  const cacheOnly = req.headers.get("x-cache-only") === "1" || monitor;
  // 유료 호출 출처: 정기 갱신 = batch, '다시 확인하기' = manual_refresh, 그 밖의 화면 검색 = guest
  // '다시 확인하기'는 같은 접속 주소·같은 조건 60초에 한 번만 새로 조회한다 (연타 방지). 그 안이면 저장된 값으로 답한다
  const wantFresh = !!opts.fresh && !cacheOnly; // 정기 갱신(batch)은 오늘 기록이 없을 때만 fresh 로 부른다 (lib/home-batch.ts)
  const doFresh = wantFresh && refreshAllowed(`${ip}|${ck}`);
  const source: PaidSource = batch ? "batch" : doFresh ? "manual_refresh" : "guest";
  // Supabase 한 곳만 기준으로 쓰는지 (위 설명)
  const dbOnly = !!opts.durable && durableOn();
  if (monitor) countStat("monitor_run");
  if (opts.peek) {
    const saved = opts.durable ? await savedFallback(opts, ck) : null;
    return saved ? Response.json(saved, { headers: { "x-cache": "PEEK", "Cache-Control": "no-store" } }) : failResponse("cache_miss");
  }
  let fromDb = false;
  // 이 요청의 유료 호출 기록 (출처 · 대상 · 결과 · 저장 행 수). 끝날 때 한 번에 남긴다 (lib/paid-log.ts)
  const ctx: PaidCtx = { caller: callerOf(source, req), cond: condHash(ck), rows: [] };
  let savedP: Promise<number | null> = Promise.resolve(null);
  try {
    const load = async (useDb = true): Promise<T | NoStore<T>> => {
      // 같은 조건이 Supabase 에 maxAgeSec 안의 값으로 남아 있으면 유료 호출 없이 그 값 (배치·점검·손님 검색 모두)
      if (opts.durable && useDb) {
        const saved = await readDurable<T>(opts.durable.table, ck, opts.durable.maxAgeSec);
        if (saved) {
          fromDb = true;
          return saved.data;
        }
      }
      if (cacheOnly || !key) throw new SearchFail("cache_miss");
      // 자동 재호출 루프 막기 (2026-12-07 수정 2-6): 같은 조건의 직전 유료 호출이 10분 안에 오류였거나, 저장하지 않는 빈 결과(항공 0편)였으면
      // 다시 유료로 부르지 않고 실패로 본다 (아래 catch 가 같은 조건 저장분을 대신 보여 준다). 손님이 누른 '다시 확인'(doFresh)은 건너뛴다
      if (!doFresh) {
        const bad = await recentFailure(ctx.cond!);
        if (bad === "error" || (bad === "empty" && opts.isEmpty)) {
          console.info("[search] fail guard", JSON.stringify({ engine: params.engine, last: bad }));
          throw new SearchFail(bad === "empty" ? "empty" : "upstream");
        }
      }
      if (rateLimited(ip)) throw new SearchFail("rate_limited");
      if (opts.dailyCap && dailyCapped(`${opts.dailyCap.scope}:${ip}`, opts.dailyCap.max)) throw new SearchFail("rate_limited");
      const fetchedAt = Date.now();
      const json = await call(params, key, budget(), source, ctx);
      let more: Record<string, unknown> | null = null;
      let partial = false;
      const next = typeof extra === "function" ? extra(json) : (extra ?? null);
      if (next && left() < 3_000) partial = true; // 시간이 없으면 추가 조회 없이 기본 결과만 (저장하지 않는다)
      else if (next) {
        try {
          more = await call(next, key, budget(), source, ctx);
        } catch {
          partial = true;
        }
      }
      const after: Record<string, unknown>[] = [];
      if (opts.follow) {
        let last = json;
        for (let i = 0; i < (opts.followPages ?? 1); i++) {
          const nextPage = opts.follow(last);
          if (!nextPage) break;
          if (left() < 3_000) {
            partial = true; // 마감이 가까우면 받은 쪽까지만
            break;
          }
          try {
            last = await call(nextPage, key, budget(), source, ctx);
            after.push(last);
          } catch {
            partial = true; // 다음 쪽이 실패하면 받은 쪽까지만 보여 주고 저장하지 않는다
            break;
          }
        }
      }
      let data = shape(json, more, after);
      // 빈 결과(항공 0편)는 '없음'으로 저장하지 않는다. 대표 공항만으로 한 번 더 찾아보고(시간이 남을 때), 그래도 비면 실패
      if (opts.isEmpty?.(data)) {
        console.warn("[search] empty", JSON.stringify({ engine: params.engine, from: params.departure_id, to: params.arrival_id, retry: !!opts.retryEmpty }));
        if (opts.retryEmpty && left() > 5_000) {
          try {
            const again = shape(await call(opts.retryEmpty, key, budget(), source, ctx), null, []);
            if (!opts.isEmpty(again)) data = again;
          } catch {
            // 다시 찾기도 실패하면 아래에서 실패로
          }
        }
        if (opts.isEmpty(data)) {
          countStat("search_empty");
          throw new SearchFail("empty");
        }
      }
      if (partial) return new NoStore(data);
      if (opts.durable) writeDurable(opts.durable.table, ck, data, { kind: opts.durable.kind, source, checkedAt: fetchedAt });
      return data;
    };
    // fresh: '다시 확인하기'처럼 지금 값을 꼭 새로 받아야 할 때는 저장된 응답을 쓰지 않는다 (Supabase 저장분도 건너뛴다)
    if (doFresh) {
      const out = await load(false);
      const data = out instanceof NoStore ? out.data : out;
      // 다시 확인한 값으로 공용 저장분도 바꿔 둔다 (Supabase 저장분은 load 가 바꾼다. Supabase 가 없을 때만 서버 캐시)
      if (!(out instanceof NoStore) && !dbOnly) await put(ck, data, opts.ttlSec ?? TRAVEL_CACHE_SEC);
      savedP = fresh(opts.onFresh, data);
      if (!batch) seen(params, false, human);
      return Response.json(data, { headers: { "x-cache": "BYPASS" } });
    }
    // 연타로 막힌 '다시 확인하기'는 저장된 값부터
    if (wantFresh && !doFresh) {
      if (dbOnly && opts.durable) {
        const saved = await readDurable<T>(opts.durable.table, ck, STALE_FALLBACK_SEC);
        if (saved) return Response.json(saved.data, { headers: { "x-cache": "COOLDOWN" } });
      } else {
        const mem = memoryHit<T>(ck);
        if (mem !== undefined) return Response.json(mem, { headers: { "x-cache": "COOLDOWN" } });
      }
    }
    let data: T;
    let reused: boolean;
    if (dbOnly) {
      const r = await once(ck, () => load());
      data = r.data instanceof NoStore ? r.data.data : r.data;
      reused = r.shared || fromDb;
    } else {
      const r = await cached<T>(ck, opts.ttlSec ?? TRAVEL_CACHE_SEC, load);
      data = r.data;
      reused = !!r.hit || fromDb;
    }
    if (!reused) savedP = fresh(opts.onFresh, data); // 저장된 응답을 다시 쓸 때는 같은 값이라 넘기지 않는다
    if (!batch && !cacheOnly) seen(params, reused, human);
    return Response.json(data, { headers: { "x-cache": reused ? (fromDb ? "HIT-DB" : "HIT") : "MISS" } });
  } catch (e) {
    // 점검 모드에서 저장분이 없으면 가짜 가격 없이 '캐시 없음' (빈 결과)
    if (monitor && e instanceof SearchFail && e.kind === "cache_miss") return Response.json(MONITOR_EMPTY, { headers: { "x-cache": "MONITOR-MISS", "Cache-Control": "no-store" } });
    // 새로 못 받았으면(외부 오류·사용량 소진·너무 잦은 요청·빈 결과) 같은 조건의 최근 저장분(48시간 안), 없으면 비슷한 조건 저장분을 기준 시각과 함께 보여 준다
    if (e instanceof SearchFail && e.kind !== "cache_miss" && opts.durable && !monitor) {
      const saved = await savedFallback(opts, ck);
      if (saved) {
        console.info("[search] saved fallback", JSON.stringify({ kind: e.kind, engine: params.engine }));
        return Response.json(saved, { headers: { "x-cache": "SAVED", "Cache-Control": "no-store" } });
      }
    }
    if (e instanceof SearchFail) return failResponse(e.kind);
    console.error("[search] unexpected", scrubKey(e instanceof Error ? `${e.name}: ${e.message}` : String(e)));
    return failResponse("upstream");
  } finally {
    // 실제 유료 호출이 있었을 때만 기록 (저장분 재사용은 0줄). 저장한 가격 행 수는 첫 호출 줄에 (저장을 마친 뒤)
    if (ctx.rows.length) {
      const sp = savedP;
      writePaidLog(async () => {
        const n = await sp;
        if (n !== null) ctx.rows[0].saved_rows = n;
        return ctx.rows;
      });
    }
  }
}

// 새로 못 받았을 때 대신 보여 줄 저장분: 같은 조건 → (없으면) fallbackKeys 를 모은 값. 둘 다 없으면 null. saved: true 를 붙인다
async function savedFallback<T>(opts: { durable?: { table: DurableTable }; isEmpty?: (d: T) => boolean; fallbackKeys?: string[]; mergeFallback?: (list: { data: T; at: number }[]) => T | null }, ck: string): Promise<(T & { saved: true }) | null> {
  if (!opts.durable) return null;
  const ok = (d: T) => !opts.isEmpty?.(d);
  const same = await readDurable<T>(opts.durable.table, ck, STALE_FALLBACK_SEC);
  if (same && ok(same.data)) return { ...same.data, saved: true };
  if (!opts.fallbackKeys?.length || !opts.mergeFallback) return null;
  const many = (await readDurableMany<T>(opts.durable.table, opts.fallbackKeys, STALE_FALLBACK_SEC)).filter((x) => ok(x.data));
  const merged = many.length ? opts.mergeFallback(many) : null;
  return merged && ok(merged) ? { ...merged, saved: true } : null;
}

// 검색 원본 응답을 그대로 받아 오고, 같은 조건의 성공 응답은 cacheMs 동안 저장해 두고 다시 쓴다.
// 실패하면 화면에 돌려줄 오류 응답(Response)을 준다
export async function serpRaw(params: Record<string, string>, cacheMs: number): Promise<Record<string, unknown> | Response> {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) return Response.json({ error: "not_configured" }, { status: 503 });
  try {
    const { data } = await cached(cacheKey("raw", params), Math.floor(cacheMs / 1000), () => call(params, key, 25_000, "guest"));
    return data;
  } catch (e) {
    if (e instanceof SearchFail) return failResponse(e.kind);
    console.error("[search] unexpected", scrubKey(e instanceof Error ? `${e.name}: ${e.message}` : String(e)));
    return failResponse("upstream");
  }
}

// 한 사람이 너무 자주 찾지 못하게 막는다. 막혔으면 돌려줄 응답, 아니면 null
export function rateLimit(req: Request): Response | null {
  return rateLimited(ipOf(req)) ? failResponse("rate_limited") : null;
}
