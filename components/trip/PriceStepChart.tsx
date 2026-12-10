"use client";

import { useEffect, useMemo, useState } from "react";
import { changedDays, daysLeft, type DayPrice } from "@/lib/booking-watch";
import { won } from "@/lib/trip";
import type { PublicWatch } from "@/lib/booking-watch-server";

// 예약 상세 '가격 변화' (시안 C, 2026-12-10)
// - 계단 그래프: 하루 하나(그날 확인한 이 호텔 최저 총액). 값이 바뀐 날에만 꺾인다 ("ㅡ __ ㅡㅡ")
// - 예약한 총액은 회색 점선, 기간 최고·최저는 위아래 점선에 금액
// - 아래 숫자 칸: 지켜본 기간 · 확인한 횟수 · 가격 바뀐 날
// 기록이 2일 미만이면 그래프 대신 한 줄 안내만 보여 준다

const W = 560;
const H = 168;
const PAD_L = 4;
const PAD_R = 4;
const PAD_T = 22;
const PAD_B = 22;
const RANGES = [
  { key: "7", label: "1주", days: 7 },
  { key: "30", label: "1개월", days: 30 },
  { key: "all", label: "전체", days: 0 },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

export function useWatchHistory(id: string, device: string | null): DayPrice[] | null {
  const [points, setPoints] = useState<DayPrice[] | null>(null);
  useEffect(() => {
    if (!device) return setPoints([]);
    let live = true;
    fetch(`/api/bookings/${id}/history`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device }) })
      .then((r) => (r.ok ? r.json() : { points: [] }))
      .then((j: { points?: DayPrice[] }) => live && setPoints(Array.isArray(j.points) ? j.points : []))
      .catch(() => live && setPoints([]));
    return () => {
      live = false;
    };
  }, [id, device]);
  return points;
}

export function PriceStepChart({ w, points }: { w: PublicWatch; points: DayPrice[] | null }) {
  const [range, setRange] = useState<RangeKey>("all");
  const shown = useMemo(() => {
    if (!points?.length) return [];
    const r = RANGES.find((x) => x.key === range)!;
    if (!r.days) return points;
    const last = dayMs(points[points.length - 1].d);
    return points.filter((p) => dayMs(p.d) >= last - (r.days - 1) * 86_400_000);
  }, [points, range]);

  const watchedDays = w.createdAt ? Math.max(1, -daysLeft(w.createdAt, Date.now()) + 1) : null;
  const stats = (
    <dl className="tb-pc-stats">
      <div>
        <dt>지켜본 기간</dt>
        <dd>{watchedDays ? `${watchedDays}일` : "-"}</dd>
      </div>
      <div>
        <dt>확인한 횟수</dt>
        <dd>{w.checks ? `${w.checks}번` : "-"}</dd>
      </div>
      <div>
        <dt>가격 바뀐 날</dt>
        <dd>{points && points.length > 1 ? `${changedDays(points)}일` : "-"}</dd>
      </div>
    </dl>
  );

  if (points === null) {
    return (
      <section className="tb-pc" aria-label="가격 변화" aria-busy>
        <h3 className="tb-pc-title">가격 변화</h3>
        <div className="tb-pc-skel" />
      </section>
    );
  }

  const last = points[points.length - 1];
  const diff = last ? w.bookedPrice - last.v : 0;
  return (
    <section className="tb-pc" aria-label="가격 변화">
      <div className="tb-pc-head">
        <h3 className="tb-pc-title">가격 변화</h3>
        {points.length > 1 && (
          <div className="tb-pc-seg" role="tablist" aria-label="기간">
            {RANGES.map((r) => (
              <button key={r.key} type="button" role="tab" aria-selected={range === r.key} className={range === r.key ? "on" : ""} onClick={() => setRange(r.key)}>
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {last ? (
        <p className="tb-pc-now">
          <b>{won(last.v)}</b>
          {diff !== 0 && <em className={diff > 0 ? "down" : "up"}>{diff > 0 ? `▼ ${won(diff)}` : `▲ ${won(-diff)}`}</em>}
          <small>예약한 총액보다 · {md(last.d)} 확인한 이 호텔 최저 총액</small>
        </p>
      ) : null}
      {shown.length > 1 ? <Steps points={shown} booked={w.bookedPrice} /> : <p className="tb-note">{points.length ? "가격 기록이 이틀 이상 쌓이면 그래프로 보여 드려요." : "아직 쌓인 가격 기록이 없어요. 확인할 때마다 하루에 한 번씩 기록해요."}</p>}
      {stats}
    </section>
  );
}

function Steps({ points, booked }: { points: DayPrice[]; booked: number }) {
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const top = Math.max(hi, booked);
  const bot = Math.min(lo, booked);
  const span = Math.max(1, top - bot);
  const t0 = dayMs(points[0].d);
  const t1 = dayMs(points[points.length - 1].d);
  // 마지막 날도 한 칸 폭을 갖게 (계단 끝이 잘리지 않게)
  const unit = (W - PAD_L - PAD_R) / (Math.round((t1 - t0) / 86_400_000) + 1);
  const x = (d: string) => PAD_L + (Math.round((dayMs(d) - t0) / 86_400_000)) * unit;
  const y = (v: number) => PAD_T + (1 - (v - bot) / span) * (H - PAD_T - PAD_B);
  let d = `M${x(points[0].d).toFixed(1)} ${y(points[0].v).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) d += ` H${x(points[i].d).toFixed(1)} V${y(points[i].v).toFixed(1)}`;
  d += ` H${(W - PAD_R).toFixed(1)}`;
  const lastP = points[points.length - 1];
  const mid = points[Math.floor(points.length / 2)];
  const pct = (px: number) => `${(px / W) * 100}%`;
  return (
    <figure className="tb-pc-chart">
      <div className="tb-pc-plot" style={{ height: H }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={`기간 최고 ${won(hi)}, 최저 ${won(lo)}, 예약한 총액 ${won(booked)}, 최근 ${won(lastP.v)}`}>
          <line x1={0} x2={W} y1={y(hi)} y2={y(hi)} className="tb-pc-hi" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={W} y1={y(lo)} y2={y(lo)} className="tb-pc-lo" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={W} y1={y(booked)} y2={y(booked)} className="tb-pc-base" vectorEffect="non-scaling-stroke" />
          <path d={d} className={`tb-pc-line${lastP.v < booked ? " down" : ""}`} fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        {hi !== booked && <span className="tb-pc-tag hi" style={{ top: y(hi) - 18 }}>최고 {won(hi)}</span>}
        {lo !== booked && <span className="tb-pc-tag lo" style={{ top: y(lo) + 3 }}>최저 {won(lo)}</span>}
        <span className="tb-pc-tag base" style={{ top: y(booked) - 18 }}>예약 {won(booked)}</span>
        <i className={`tb-pc-dot${lastP.v < booked ? " down" : ""}`} style={{ left: pct(x(lastP.d)), top: y(lastP.v) }} aria-hidden />
      </div>
      <figcaption>
        <span>{md(points[0].d)}</span>
        {points.length > 2 && <span>{md(mid.d)}</span>}
        <span>{md(lastP.d)}</span>
      </figcaption>
    </figure>
  );
}

// 무료취소 일정: 오늘 → 지켜보기 끝 → 무료취소 마감 → 체크인
export function CancelTimeline({ w }: { w: PublicWatch }) {
  const now = Date.now();
  const cin = `${w.checkIn}T15:00:00+09:00`;
  const steps = [
    { k: "today", label: "오늘", at: new Date(now).toISOString(), tone: "now" },
    ...(w.status === "active" ? [{ k: "watch", label: "지켜보기 끝", at: w.watchUntil, tone: "" }] : []),
    ...(w.freeCancelUntil ? [{ k: "cancel", label: "무료취소 마감", at: w.freeCancelUntil, tone: "due" }] : []),
    { k: "in", label: "체크인", at: cin, tone: "" },
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const left = w.freeCancelUntil ? daysLeft(w.freeCancelUntil, now) : null;
  return (
    <section className="tb-ct" aria-label="무료취소 일정">
      <div className="tb-pc-head">
        <h3 className="tb-pc-title">무료취소 일정</h3>
        {left !== null && <span className={`tb-ct-left${left <= 3 ? " due" : ""}`}>{left > 0 ? `${left}일 남음` : left === 0 ? "오늘 마감" : "마감 지남"}</span>}
      </div>
      <ol className="tb-ct-line">
        {steps.map((s) => (
          <li key={s.k} className={s.tone}>
            <i aria-hidden />
            <strong>{s.label}</strong>
            <small>{stamp(s.at, s.k === "today")}</small>
          </li>
        ))}
      </ol>
      {!w.freeCancelUntil && <p className="tb-note">무료취소 마감을 적지 않아서 체크인 전날 18시를 마감으로 보고 있어요.</p>}
    </section>
  );
}

const WD = ["일", "월", "화", "수", "목", "금", "토"];
function stamp(iso: string, dateOnly: boolean): string {
  const k = new Date(Date.parse(iso) + 9 * 3_600_000);
  const base = `${k.getUTCMonth() + 1}.${k.getUTCDate()} (${WD[k.getUTCDay()]})`;
  return dateOnly ? base : `${base} ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}
