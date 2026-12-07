import { kstDate } from "@/lib/booking-watch";
import { applyPrices, CapReached, cronAuthorized, finalNotice, groupKey, patchRows, stayPricesFor, type WatchRow } from "@/lib/booking-watch-server";
import { flushPending } from "@/lib/notify";
import { sb, supabaseOn } from "@/lib/supabase-server";
import { countStat } from "@/lib/site-stats";
import { runHomeBatch, type BatchOut } from "@/lib/home-batch";

// 가격 지킴이 크론. Supabase Cron이 15분마다 부른다 (supabase/price-watch.sql).
// 1) 지켜보기 끝(무료 취소 마감 하루 전, 한국 낮 시간)이 지났거나 마감까지 하루도 안 남은 예약은 조회 없이 끝낸다
// 2) 다시 볼 때가 된 예약을 같은 숙소·날짜·인원끼리 묶어, 오래된 순으로 한 번에 최대 10묶음만 조회한다 (묶음당 조회 1번)
// 3) 하루 유료 조회 상한을 넘으면 바로 멈추고, 24초가 지나면 남은 묶음은 다음 실행으로 넘긴다
// 4) 시간이 남으면 홈 관심 여행지 정기 갱신을 한 번 (lib/home-batch.ts, 실패해도 가격 지킴이 결과와 상관없다)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_GROUPS = 10;
const enc = encodeURIComponent;
const STOP_AT_MS = 24_000;
const BATCH_END_MS = 55_000; // 홈 정기 갱신은 이 안에서만 (함수 시간 60초)
const RETRY_MS = 60 * 60_000; // 조회 실패한 묶음은 1시간 뒤에 다시
const KEEP_DAYS = 30; // 끝난 예약은 체크아웃 30일 뒤 지운다

export async function POST(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!supabaseOn()) return Response.json({ error: "not_configured" }, { status: 503 });
  countStat("cron_run"); // 관리자 화면 '자동 확인' 신호등
  const started = Date.now();
  const nowIso = new Date(started).toISOString();
  let step = "expire";
  const out = { expired: 0, groups: 0, checked: 0, failed: 0, cap: false, timeUp: false, emailed: 0 };
  const saved = { saved: 0 }; // 가격 지킴이가 실제로 저장한 가격 기록 행 수
  let batch: BatchOut | null = null;
  try {
    // or=(…) 안에서는 시각의 ':'·'.'를 따옴표로 감싸야 해서, 두 조건을 따로 끝낸다
    const dayLater = new Date(started + 86_400_000).toISOString();
    for (const cond of [`watch_until=lte.${enc(nowIso)}`, `check_in=lte.${kstDate(started)}`, `free_cancel_until=lte.${enc(dayLater)}`]) {
      const gone = await sb<WatchRow[]>(`watched_bookings?status=eq.active&${cond}`, {
        method: "PATCH",
        body: { status: "expired" },
        prefer: "return=representation",
      });
      out.expired += gone.length;
      // 마감 하루 전에 끝난 예약은 "끝까지 확인했어요" 요약 알림 (체크인이 지나서 끝난 예약은 알리지 않는다)
      if (!cond.startsWith("check_in")) for (const r of gone) await finalNotice(r, started);
    }
    step = "cleanup";
    const old = new Date(started - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    await sb(`watched_bookings?status=neq.active&check_out=lt.${old}`, { method: "DELETE", prefer: "return=minimal" });
    // 알림함은 90일 지나면 지운다 (표가 아직 없으면 건너뛴다)
    const noticeOld = new Date(started - 90 * 86_400_000).toISOString();
    await sb(`watch_notices?created_at=lt.${enc(noticeOld)}`, { method: "DELETE", prefer: "return=minimal" }).catch(() => {});
    // 검색 저장분(2026-12-02 새 표)은 재사용 시간(3·6시간)이 지나면 쓰지 않으므로 이틀 지난 것만 지운다 (표가 아직 없으면 건너뛴다)
    const cacheOld = new Date(started - 2 * 86_400_000).toISOString();
    for (const t of ["stay_search_cache", "flight_search_cache"]) await sb(`${t}?checked_at=lt.${enc(cacheOld)}`, { method: "DELETE", prefer: "return=minimal" }).catch(() => {});

    step = "due";
    const due = await sb<WatchRow[]>(`watched_bookings?status=eq.active&next_check_at=lte.${enc(nowIso)}&order=next_check_at.asc&limit=200`);
    const groups = new Map<string, WatchRow[]>();
    for (const r of due) {
      const k = groupKey(r);
      if (!groups.has(k) && groups.size >= MAX_GROUPS) continue;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    for (const rows of groups.values()) {
      const left = STOP_AT_MS - (Date.now() - started);
      if (left < 4_000) {
        out.timeUp = true;
        break;
      }
      out.groups++;
      try {
        const prices = await stayPricesFor(rows[0], Math.min(15_000, left));
        await applyPrices(rows, prices, Date.now(), saved);
        out.checked += rows.length;
      } catch (e) {
        if (e instanceof CapReached) {
          out.cap = true;
          break;
        }
        out.failed++;
        await patchRows(rows.map((r) => r.id), { next_check_at: new Date(Date.now() + RETRY_MS).toISOString() }).catch(() => {});
      }
    }
    step = "email";
    if (Date.now() - started < STOP_AT_MS) out.emailed = await flushPending(Date.now());
    step = "batch";
    try {
      batch = await runHomeBatch(Math.floor(started / (15 * 60_000)), () => BATCH_END_MS - (Date.now() - started));
    } catch (e) {
      console.error("[home-batch] run", e instanceof Error ? e.message : e);
    }
  } catch (e) {
    console.error("[price-watch] cron", e instanceof Error ? e.message : e);
    countStat("cron_error");
    await logCronRun(started, out, saved.saved, batch, `db_error:${step}`);
    // 어느 단계에서 멈췄는지 응답에 남긴다 (Supabase의 net._http_response 에서 볼 수 있게, 비밀값·내용은 넣지 않는다)
    return Response.json({ error: "db", step, detail: e instanceof Error ? e.message.slice(0, 40) : "", ...out }, { status: 502 });
  }
  const summary = await logCronRun(started, out, saved.saved, batch, null);
  return Response.json({ ok: true, ...out, batch, summary });
}

// [2026-12-07] 크론 한 번의 실제 결과를 cron_run_log 표에 남긴다 (supabase/fix1-2026-12-07.sql).
// pg_cron 기록의 '1 row'는 요청을 보냈다는 뜻일 뿐이라, 여기서 요청 수 · 실제 저장된 가격 행 수 · 실패 수 · 건너뛴 이유를 남긴다.
// 표가 아직 없으면 조용히 건너뛴다 (응답 JSON summary 에는 늘 같은 값이 있다 → net._http_response 에서도 볼 수 있다)
type Out = { groups: number; checked: number; failed: number; cap: boolean; timeUp: boolean; expired: number; emailed: number };
async function logCronRun(started: number, out: Out, watchSaved: number, batch: BatchOut | null, error: string | null) {
  const reasons = [
    ...(out.cap ? ["watch_daily_cap"] : []),
    ...(out.timeUp ? ["watch_time_up"] : []),
    ...(!out.groups ? ["watch_none_due"] : []),
    ...(batch?.stop ? [`batch_${batch.stop}`] : []),
    ...(batch?.reasons ?? []).map((r) => `batch_${r}`),
    ...(!batch && !error ? ["batch_not_run"] : []),
    ...(error ? [error] : []),
  ];
  const summary = {
    requested: out.groups + (batch?.calls ?? 0), // 실제 유료 조회 요청 수 (가격 지킴이 묶음 + 배치 호출)
    saved_rows: watchSaved + (batch?.rows ?? 0), // 실제로 DB 에 저장한 가격 기록 행 수
    failed: out.failed + (batch?.failed ?? 0),
    skipped: reasons.join(",").slice(0, 300),
  };
  // 2026-12-07 수정 2-8: 바로 알아볼 수 있는 상태 한 칸 (supabase/fix2-2026-12-07.sql 의 status · target_cities · error_msg)
  const status = cronStatus(summary.requested, summary.saved_rows, error);
  if (status === "warning_zero_rows" || status === "error") console.warn("[cron] " + status, JSON.stringify({ ...summary, error }));
  const row = { job: "check-prices", ...summary, ms: Date.now() - started, detail: { watch: out, watch_saved: watchSaved, batch } };
  const extra = { status, target_cities: out.groups + (batch?.targets ?? 0), error_msg: error ? error.slice(0, 300) : batch?.failed ? (batch.reasons.filter((r) => /fail/.test(r)).join(",").slice(0, 300) || null) : null };
  // 새 칸이 아직 없으면(SQL 실행 전) 예전 칸만으로 다시 남긴다
  await sb("cron_run_log", { method: "POST", body: { ...row, ...extra }, prefer: "return=minimal" }).catch(() => sb("cron_run_log", { method: "POST", body: row, prefer: "return=minimal" }).catch(() => {}));
  return { ...summary, status };
}

// 실행 상태: error(멈춤) · warning_zero_rows(유료 요청은 했는데 저장 0행) · idle(할 일이 없어 요청 0) · ok
function cronStatus(requested: number, saved: number, error: string | null): "ok" | "idle" | "warning_zero_rows" | "error" {
  if (error) return "error";
  if (requested > 0 && saved === 0) return "warning_zero_rows";
  return requested > 0 ? "ok" : "idle";
}
