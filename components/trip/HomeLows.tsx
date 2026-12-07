"use client";

import { useEffect, useState } from "react";
import { addDays } from "@/lib/dates";
import { won, type StayQuery } from "@/lib/trip";
import type { HomeLow } from "@/lib/usual-price";
import { recordAgeText } from "@/lib/checked-at";
import { DealBadge } from "./DealBadge";

// 홈 '평소보다 낮은 숙소': 서버에 이미 쌓인 가격 기록만 읽는다 (외부 검색 호출 0회).
// 같은 숙소 기록이 5일치 이상 쌓이고 그 평균보다 10% 이상 낮은 기록이 있을 때만 보인다. 없으면 이 칸 자체가 없다.
// 2026-12-02 Part 2-11: 한 줄 띠 → 가로 3칸 카드 격자 (1~2장이면 왼쪽부터, 휴대폰은 1열).
// '총액 보기'는 유료 강제 재조회(manual_refresh)를 부르지 않고 같은 숙소·날짜·인원의 상세 화면으로 간다 (저장된 가격 먼저)
export function HomeLows({ onOpen }: { onOpen: (token: string, q: StayQuery) => void }) {
  const [items, setItems] = useState<HomeLow[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/home/lows")
      .then((r) => (r.ok ? (r.json() as Promise<{ items: HomeLow[] }>) : { items: [] }))
      .then((d) => live && setItems(Array.isArray(d.items) ? d.items : []))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!items.length) return null;
  return (
    <section className="tb-sec">
      <h2>평소보다 낮은 숙소</h2>
      <div className="tb-lows">
        {items.map((x) => (
          <LowCard key={`${x.token}${x.stayDate}`} x={x} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

function LowCard({ x, onOpen }: { x: HomeLow; onOpen: (token: string, q: StayQuery) => void }) {
  const adults = 2; // 기록을 성인 2명 조건으로만 모은다 (app/api/home/lows)
  const q: StayQuery = { place: x.place, checkIn: x.stayDate, checkOut: addDays(x.stayDate, x.nights), adults, budget: 0, taste: "" };
  // 평균·할인율이 없으면 배지와 평균 줄을 숨긴다. 기준 시점도 데이터 값 그대로, 없으면 그 줄을 숨긴다
  const hasAvg = x.avg > 0 && x.pct > 0 && x.days > 0;
  const when = recordAgeText(x.at); // "오늘 기록" · "N일 전 기록" (기록이 없으면 줄을 숨긴다)
  return (
    <article className="tb-lowcard">
      <div className="tb-lowcard-top">
        <strong title={x.name}>{x.name}</strong>
        <small>
          {x.place} · {md(x.stayDate)} 체크인 {x.nights}박 · 성인 {adults}명
        </small>
      </div>
      <div className="tb-lowcard-bot">
        <div className="tb-lowcard-price">
          {hasAvg && <DealBadge pct={x.pct} />}
          <b>{won(x.total)}</b>
          {hasAvg && (
            <small>
              {x.days}일 평균 {won(x.avg)}
            </small>
          )}
          {when && <small className="tb-lowcard-when">{when}</small>}
        </div>
        <button type="button" className="tb-btn-line" onClick={() => onOpen(x.token, q)} aria-label={`${x.name} ${x.nights}박 지금 총액 보기${when ? ` (${when})` : ""}`}>
          지금 총액 보기
        </button>
      </div>
    </article>
  );
}
