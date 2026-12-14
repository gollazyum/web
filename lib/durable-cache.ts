import { after } from "next/server";
// Supabase 호출은 서버 전용 모듈(supabase-server, server-only)을 쓸 때만 불러온다 (검색 공통 모듈의 테스트가 깨지지 않게)
export const durableOn = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const supabaseOn = durableOn;
const db = () => import("./supabase-server");

// 검색 결과를 Supabase 에 남겨 두는 오래가는 캐시 (2026-12-02 Part 1 B-4·B-5). 서버에서만 쓴다.
// 서버 메모리·KV·Next 데이터 캐시는 배포·인스턴스·지역마다 따로라 같은 조건이 다시 유료 조회될 수 있다.
// 그래서 유료 호출 직전에 이 표를 한 번 더 본다:
// - stay_search_cache : 숙소 목록·숙소 한 곳 예약처 가격. 같은 조건이 3시간 안에 조회됐으면 그 값을 쓴다
// - flight_search_cache: 항공 검색. 같은 조건이 6시간 안에 조회됐으면 그 값을 쓴다
// 키는 lib/search-cache.ts cacheKey (조건 정규화 + sha256). 표·RLS·권한은 supabase/part1-2026-12-02.sql.
// 표가 아직 없거나 실패하면 조용히 건너뛴다 (검색은 그대로 된다)
export type DurableTable = "stay_search_cache" | "flight_search_cache";
export const STAY_REUSE_SEC = 3 * 60 * 60;
// 숙소 한 곳 예약처 가격(단건 확인)은 6시간 재사용 (2026-12-07 수정 2-6). 손님이 누른 '다시 확인'은 이 값과 상관없이 새로 조회한다
export const VERIFIED_REUSE_SEC = 6 * 60 * 60;
export const FLIGHT_REUSE_SEC = 6 * 60 * 60;
// 항공 저장 시간: 기본 6시간. 환경변수 FLIGHT_CACHE_HOURS 로 6~12시간 사이에서 바꿀 수 있다
export function flightCacheSec(env = process.env.FLIGHT_CACHE_HOURS): number {
  const h = Number(env);
  return Number.isFinite(h) && h >= 6 && h <= 12 ? Math.round(h * 3600) : FLIGHT_REUSE_SEC;
}

type Row = { data: unknown; checked_at: string };

export async function readDurable<T>(table: DurableTable, key: string, maxAgeSec: number, now = Date.now()): Promise<{ data: T; at: number } | null> {
  if (!supabaseOn()) return null;
  try {
    const since = new Date(now - maxAgeSec * 1000).toISOString();
    const qs = new URLSearchParams({ select: "data,checked_at", cache_key: `eq.${key}`, checked_at: `gte.${since}`, order: "checked_at.desc", limit: "1" });
    const { sb } = await db();
    const row = (await sb<Row[]>(`${table}?${qs}`))?.[0];
    if (!row || row.data === null || typeof row.data !== "object") return null;
    return { data: row.data as T, at: Date.parse(row.checked_at) };
  } catch {
    return null;
  }
}

// 저장분이 없거나 오래돼 새로 받지 못했을 때(외부 오류·빈 결과) 대신 보여 줄 수 있는 최대 나이: 48시간
export const STALE_FALLBACK_SEC = 48 * 60 * 60;

// 여러 키를 한 번에 (항공 '모든 공항' 검색이 비었을 때 같은 노선의 개별 공항 저장분을 모아 쓴다). 없거나 실패하면 빈 배열
export async function readDurableMany<T>(table: DurableTable, keys: string[], maxAgeSec: number, now = Date.now()): Promise<{ key: string; data: T; at: number }[]> {
  if (!supabaseOn() || !keys.length) return [];
  try {
    const since = new Date(now - maxAgeSec * 1000).toISOString();
    const qs = new URLSearchParams({ select: "cache_key,data,checked_at", checked_at: `gte.${since}`, limit: String(keys.length) });
    const { sb } = await db();
    const rows = (await sb<(Row & { cache_key: string })[]>(`${table}?${qs}&cache_key=in.(${keys.map((k) => encodeURIComponent(`"${k}"`)).join(",")})`)) ?? [];
    return rows.filter((r) => r.data !== null && typeof r.data === "object").map((r) => ({ key: r.cache_key, data: r.data as T, at: Date.parse(r.checked_at) }));
  } catch {
    return [];
  }
}

// 응답을 보낸 뒤에 저장한다 (기다리는 시간이 늘지 않게). 같은 키는 새 값으로 바꾼다.
// checkedAt: 이 값을 외부에서 실제로 받은 시각. [옛 값 덮어쓰기 방지] 같은 키에 더 최근 시각의 값이 이미 있으면 바꾸지 않는다
// (supabase/fix1-2026-12-07.sql put_search_cache. 함수가 아직 없으면 예전처럼 그냥 바꾼다)
export function writeDurable(table: DurableTable, key: string, data: unknown, meta: { kind: string; source: string; checkedAt?: number }): void {
  if (!supabaseOn()) return;
  const checked_at = new Date(meta.checkedAt ?? Date.now()).toISOString();
  const kind = meta.kind.slice(0, 20);
  const source = meta.source.slice(0, 20);
  const job = async () => {
    const { sb, rpc } = await db();
    try {
      await rpc("put_search_cache", { p_table: table, p_key: key, p_kind: kind, p_source: source, p_data: data, p_checked_at: checked_at });
      return;
    } catch {
      // 함수가 아직 없으면(SQL 실행 전) 아래 예전 방식
    }
    try {
      await sb(`${table}?on_conflict=cache_key`, {
        method: "POST",
        body: { cache_key: key, kind, source, data, checked_at },
        prefer: "resolution=merge-duplicates,return=minimal",
      });
    } catch (e) {
      console.error("[durable-cache] save", table, e instanceof Error ? e.message : e);
    }
  };
  try {
    after(job);
  } catch {
    void job();
  }
}
