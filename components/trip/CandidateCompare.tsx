"use client";

import { useState } from "react";
import type { TripItem } from "@/lib/trips";
import { hotelNameKo } from "@/lib/hotelText";
import { hasFreeCancel } from "@/lib/stay-filters";
import { stationKm, stationOf, stationStraightOf } from "@/lib/stay-reason";
import { nightsOf, won } from "@/lib/trip";
import { PriceTag } from "./PriceTag";
import { shownPrice, usePriceVersion, useServerLastPrices } from "./prices";

// 내 후보 맞비교 표 (2026-12-08 1단계). 한 여행에 찜한 숙소를 나란히 놓고 항목마다 더 나은 칸을 진하게 표시한다.
// - 값은 이미 받아 둔 것만 쓴다 (예약처 가격을 새로 부르지 않는다. 서버 가격 기록의 마지막 확인가는 채운다: 외부 유료 조회 0회)
// - 총액: 예약처에서 확인한 금액(방금·지난 확인)끼리만 견준다. 확인 전 예상가는 강조하지 않는다
// - 무료 취소: 받은 정보에 있으면 '있음', 없으면 '확인 필요' (없다고 단정하지 않는다)
// - 다음 단계: 손님이 직접 넣는 비교 항목(AI가 기존 정보로 채움), 계정 저장
export const COMPARE_MAX = 4;

type Cell = { best: boolean };

export function CandidateCompare<T extends TripItem>({ items, onOpen }: { items: T[]; onOpen: (s: T) => void }) {
  usePriceVersion();
  const [picked, setPicked] = useState<string[]>(() => items.slice(0, COMPARE_MAX).map((s) => s.hotel.token));
  const [note, setNote] = useState("");
  const shown = items.filter((s) => picked.includes(s.hotel.token));
  if (items.length < 2) return null;

  const toggle = (token: string) => {
    setNote("");
    if (picked.includes(token)) {
      if (picked.length <= 2) return setNote("두 곳 이상 있어야 견줄 수 있어요");
      setPicked(picked.filter((t) => t !== token));
    } else if (picked.length >= COMPARE_MAX) setNote(`한 번에 ${COMPARE_MAX}곳까지 견줄 수 있어요. 한 곳을 먼저 빼 주세요`);
    else setPicked([...picked, token]);
  };

  // 날짜·인원이 다르면 총액은 같은 잣대가 아니다
  const sameCond = shown.every((s) => s.query.checkIn === shown[0].query.checkIn && s.query.checkOut === shown[0].query.checkOut && s.query.adults === shown[0].query.adults && (s.query.rooms ?? 1) === (shown[0].query.rooms ?? 1) && (s.query.childAges ?? []).join(".") === (shown[0].query.childAges ?? []).join("."));
  const prices = shown.map((s) => shownPrice(s.hotel, s.query));
  const checked = prices.map((p) => (p.value !== null && !p.none && (p.verified || p.stale) ? p.value : null));
  const kms = shown.map((s) => stationKm(s.hotel));
  const fcs = shown.map((s, i) => hasFreeCancel(s.hotel) || !!prices[i].fc);
  const ratings = shown.map((s) => s.hotel.rating ?? null);

  // 값이 있는 칸이 2곳 이상이고, 모두 같지 않을 때만 가장 나은 칸을 고른다
  const bestOf = (vals: (number | null)[], dir: "min" | "max"): Cell[] => {
    const have = vals.filter((v): v is number => v !== null);
    if (have.length < 2 || have.every((v) => v === have[0])) return vals.map(() => ({ best: false }));
    const b = dir === "min" ? Math.min(...have) : Math.max(...have);
    return vals.map((v) => ({ best: v === b }));
  };
  const priceBest = sameCond ? bestOf(checked, "min") : shown.map(() => ({ best: false }));
  const kmBest = bestOf(kms, "min");
  const ratingBest = bestOf(ratings, "max");
  const fcBest = fcs.some(Boolean) && !fcs.every(Boolean) ? fcs.map((x) => ({ best: x })) : fcs.map(() => ({ best: false }));
  const nights = nightsOf(shown[0]?.query ?? items[0].query);

  return (
    <section className="tb-mycmp" aria-label="내 후보 맞비교">
      <LastPrices items={shown} />
      <header className="tb-mycmp-head">
        <strong>내 후보 맞비교</strong>
        <small>진하게 표시한 칸이 이 후보들 중 더 나은 쪽이에요</small>
      </header>
      {items.length > 2 && (
        <div className="tb-mycmp-pick" role="group" aria-label="비교할 숙소 고르기">
          {items.map((s) => {
            const on = picked.includes(s.hotel.token);
            return (
              <button key={s.hotel.token} type="button" aria-pressed={on} className={on ? "on" : undefined} onClick={() => toggle(s.hotel.token)}>
                {hotelNameKo(s.hotel.name)}
              </button>
            );
          })}
        </div>
      )}
      {note && <p className="tb-mycmp-note" role="status">{note}</p>}
      <div className="tb-mycmp-scroll">
        <table className="tb-mycmp-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="tb-sr">항목</span>
              </th>
              {shown.map((s) => (
                <th key={s.hotel.token} scope="col">
                  <button type="button" className="tb-mycmp-name" onClick={() => onOpen(s)} aria-label={`${s.hotel.name} 예약처별 총액 보기`}>
                    {hotelNameKo(s.hotel.name)}
                    {hotelNameKo(s.hotel.name) !== s.hotel.name && <small lang="ja">{s.hotel.name}</small>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{sameCond ? `${nights}박 총액` : "총액"}</th>
              {shown.map((s, i) => (
                <Td key={s.hotel.token} best={priceBest[i].best}>
                  {!prices[i].none && prices[i].value !== null ? (
                    <span className="tb-mycmp-price">
                      <PriceTag est={!prices[i].verified} past={!!prices[i].stale} />
                      <b>{won(prices[i].value!)}</b>
                    </span>
                  ) : (
                    <Dash label="확인한 예약처 가격 없음" />
                  )}
                </Td>
              ))}
            </tr>
            <tr>
              <th scope="row">역까지</th>
              {shown.map((s, i) => {
                // 좌표가 있으면 견주는 값과 같은 직선 거리를 굵게, 검색에 온 걸음 시간은 아래 작은 줄로. 좌표가 없으면 검색에 온 값만
                const line = stationStraightOf(s.hotel);
                const st = line ?? stationOf(s.hotel);
                const walk = line && s.hotel.near && s.hotel.near.name === line.name ? ` · ${s.hotel.near.how} ${s.hotel.near.mins}분` : "";
                return (
                  <Td key={s.hotel.token} best={kmBest[i].best}>
                    {st ? (
                      <span className="tb-mycmp-two">
                        <b>{st.text}</b>
                        <small>
                          {st.name}
                          {walk}
                        </small>
                      </span>
                    ) : (
                      <Dash label="역까지 거리 정보 없음" />
                    )}
                  </Td>
                );
              })}
            </tr>
            <tr>
              <th scope="row">무료 취소</th>
              {shown.map((s, i) => (
                <Td key={s.hotel.token} best={fcBest[i].best}>
                  {fcs[i] ? <b>있음</b> : <span className="tb-mycmp-unk">확인 필요</span>}
                </Td>
              ))}
            </tr>
            <tr>
              <th scope="row">후기 점수</th>
              {shown.map((s, i) => (
                <Td key={s.hotel.token} best={ratingBest[i].best}>
                  {s.hotel.rating ? (
                    <span className="tb-mycmp-two">
                      <b>★ {s.hotel.rating.toFixed(1)}</b>
                      {s.hotel.reviews ? <small>후기 {s.hotel.reviews.toLocaleString("ko-KR")}개</small> : null}
                    </span>
                  ) : (
                    <Dash label="후기 점수 정보 없음" />
                  )}
                </Td>
              ))}
            </tr>
            <tr>
              <th scope="row">등급</th>
              {shown.map((s) => (
                <Td key={s.hotel.token} best={false}>
                  {s.hotel.stars ? `${s.hotel.stars}성급` : s.hotel.kind ? <span className="tb-mycmp-unk">{s.hotel.kind}</span> : <Dash label="등급 정보 없음" />}
                </Td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="tb-mycmp-foot">
        {sameCond ? "총액은 예약처에서 확인한 금액끼리만 견줘요. ‘확인 전’ 금액은 검색 목록의 예상가예요." : "날짜나 인원이 다른 후보가 섞여 있어 총액은 견주지 않았어요."} 역까지는 가까운 역까지 직선 거리로 견줘요.
      </p>
    </section>
  );
}

function Td({ best, children }: { best: boolean; children: React.ReactNode }) {
  return (
    <td className={best ? "best" : undefined}>
      {children}
      {best && <span className="tb-sr"> (더 나은 쪽)</span>}
    </td>
  );
}

function Dash({ label }: { label: string }) {
  return (
    <span className="tb-dash">
      <span aria-hidden>—</span>
      <span className="tb-sr">{label}</span>
    </span>
  );
}

// 서버 가격 기록의 마지막 확인가를 채운다 (후보마다 검색 조건이 다를 수 있어 한 곳씩)
function LastPrices<T extends TripItem>({ items }: { items: T[] }) {
  return (
    <>
      {items.map((s) => (
        <LastPrice key={`${s.hotel.token}|${s.query.checkIn}`} item={s} />
      ))}
    </>
  );
}
function LastPrice<T extends TripItem>({ item }: { item: T }) {
  useServerLastPrices([item.hotel], item.query);
  return null;
}
