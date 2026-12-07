import { createHash } from "node:crypto";
import { after } from "next/server";
import type { PaidSource } from "./paid-usage";

// 외부 유료 검색 호출 한 번 한 번의 기록 (Supabase paid_call_log, supabase/fix2-2026-12-07.sql). 서버에서만 쓴다.
// 2026-12-07 수정 2-5: 어디서(caller_type) 무엇을(target) 불렀고 결과가 어땠는지(status)·실제 저장한 행 수(saved_rows)를 남긴다.
// - 검색어·IP·기기 번호는 남기지 않는다. 조건은 저장 키의 짧은 해시(cond)만 (같은 조건 반복 호출을 묶어 보려고)
// - 표가 아직 없거나(SQL 실행 전) 저장에 실패해도 검색 응답에는 아무 영향이 없다
// - 점검 모드(x-triphint-monitor)는 유료 호출을 하지 않으므로 여기 오지 않는다 (monitor_run 통계로 따로 센다)

export type CallerType = "user_search" | "user_refresh" | "ai_chat" | "cron" | "monitor";
export type CallTarget = "hotel_list" | "hotel_verified" | "flight" | "shopping";
export type CallStatus = "success" | "empty" | "error";

export type PaidLogRow = {
  caller_type: CallerType;
  target: CallTarget;
  engine: string;
  status: CallStatus | "summary";
  saved_rows: number | null; // 이 호출로 실제 저장한 가격 기록 행 수 (모르면 null: 배치는 cron_run_log 에 따로 센다)
  error: string | null; // 실패 종류 (quota · upstream …). 원문은 남기지 않는다
  cond: string | null; // 같은 조건 묶음용 해시
  ms: number | null;
  requested?: number | null; // 요약 줄(status=summary): 요청한 곳 수
  failed?: number | null; // 요약 줄: 실패한 곳 수
};

// 화면 '도우미'(/chat)가 보낸 검색이면 x-triphint-caller: ai_chat (components/trip/api.ts)
export const CALLER_HEADER = "x-triphint-caller";

export function callerOf(source: PaidSource, req?: Request | null): CallerType {
  if (source === "batch") return "cron";
  if (source === "manual_refresh") return "user_refresh";
  return req?.headers.get(CALLER_HEADER) === "ai_chat" ? "ai_chat" : "user_search";
}

export function targetOf(params: Record<string, string>): CallTarget {
  if (params.engine === "google_flights") return "flight";
  if (params.engine === "google_hotels") return params.property_token ? "hotel_verified" : "hotel_list";
  return "shopping";
}

const arr = (v: unknown) => (Array.isArray(v) ? v.length : 0);

// 외부 응답이 비었는지 (성공 응답이지만 쓸 결과가 없음)
export function emptyOf(params: Record<string, string>, json: Record<string, unknown>): boolean {
  const t = targetOf(params);
  if (t === "flight") return arr(json.best_flights) + arr(json.other_flights) === 0;
  if (t === "hotel_verified") return arr(json.prices) + arr(json.featured_prices) === 0;
  if (t === "hotel_list") return arr(json.properties) === 0 && typeof json.property_token !== "string";
  return arr(json.shopping_results) === 0 && !json.product_results;
}

export const condHash = (key: string) => createHash("sha1").update(key).digest("hex").slice(0, 16);

const dbOn = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
let missingTable = false;

async function insert(rows: PaidLogRow[]): Promise<void> {
  if (!rows.length || !dbOn() || missingTable) return;
  try {
    const { sb } = await import("./supabase-server");
    await sb("paid_call_log", { method: "POST", body: rows.map((r) => ({ ...r, day: kst() })), prefer: "return=minimal" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/db 404/.test(msg)) missingTable = true; // SQL 실행 전: 이 인스턴스에서는 더 시도하지 않는다
    console.error("[paid-log]", msg);
  }
}

const kst = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

// 응답을 보낸 뒤 기록한다 (서버리스 함수가 끝나기 전까지 기다리게 after 로 건다). 요청 밖이면 바로 보낸다. 절대 던지지 않는다
export function writePaidLog(rows: PaidLogRow[] | (() => Promise<PaidLogRow[]>)): void {
  const job = async () => insert(typeof rows === "function" ? await rows().catch(() => []) : rows);
  try {
    after(job);
  } catch {
    void job();
  }
}

// 같은 조건(cond)의 가장 최근 유료 호출이 within 초 안에 빈 결과·오류였는지. 그랬다면 그 상태, 아니면 null.
// 자동 재호출 루프 막기용 (손님이 직접 누른 '다시 확인'은 이 검사를 건너뛴다). 못 읽으면 null (막지 않는다)
export const FAIL_GUARD_SEC = 10 * 60;
export async function recentFailure(cond: string, within = FAIL_GUARD_SEC): Promise<CallStatus | null> {
  if (!dbOn() || missingTable) return null;
  try {
    const { sb } = await import("./supabase-server");
    const since = new Date(Date.now() - within * 1000).toISOString();
    const rows = await sb<{ status: string }[]>(`paid_call_log?cond=eq.${cond}&status=neq.summary&at=gte.${encodeURIComponent(since)}&select=status&order=at.desc&limit=1`);
    const s = rows?.[0]?.status;
    return s === "empty" || s === "error" ? s : null;
  } catch (e) {
    if (e instanceof Error && /db 404/.test(e.message)) missingTable = true;
    return null;
  }
}
