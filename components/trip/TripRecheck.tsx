"use client";

import { useState } from "react";
import { sellerRows, type SellerRow } from "@/lib/hotels";
import { linkRel, sellerDef } from "@/lib/hotel-sellers";
import { stayHref } from "@/lib/trip-url";
import { decodeTrip, sharePath, type SharedTrip as Shared } from "@/lib/trip-share";
import { guestText, nightsOf, won, type StayQuery } from "@/lib/trip";
import type { TripItem } from "@/lib/trips";
import { refreshSummary, stayPrices } from "./api";
import { checkedAtOf, setVerified, shownPrice } from "./prices";
import { changeText, MIN_DIFF, savedBaseFor } from "./saved-price";
import { IconOut } from "./icons";

const md = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
const hq = (q: StayQuery) => ({ q: q.place, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults, rooms: q.rooms, childAges: q.childAges });

// 누를 때마다 저장된 조건으로 예약처 가격을 새로 받는다 (이 탭·서버에 저장된 값을 쓰지 않는다). 계속 조회하거나 서버에서 따로 지켜보지 않는다
// null: 불러오지 못함, []: 이 날짜에 이 숙소 가격이 없음
export async function recheck(token: string, name: string, q: StayQuery): Promise<SellerRow[] | null> {
  const r = await stayPrices(token, q, name, true);
  if (!r.ok) return null;
  const rows = sellerRows(r.data.sources, nightsOf(q), name, hq(q));
  setVerified(token, q, rows, true, checkedAtOf(r)); // 마이 카드·목록·상세 금액도 같은 값으로 맞춘다
  return rows;
}

const hm = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// 숙소 한 곳의 결과 한 줄: 담을 때 금액과 견준 차이 + 확인 시각
type Line = { token: string; name: string; text: string; tone: "down" | "up" | "same" | "none" };
export function recheckLine(name: string, base: { price: number | null; verified: boolean } | undefined, rows: SellerRow[] | null, at: number): Omit<Line, "token"> {
  if (rows === null) return { name, text: "지금은 가격을 불러오지 못했어요", tone: "none" };
  if (!rows.length) return { name, text: "이 날짜엔 이 숙소를 찾지 못했어요", tone: "none" };
  const now = rows[0].cost;
  const when = ` · ${hm(at)} 확인`;
  if (!base || base.price === null) return { name, text: `지금 ${won(now)}${when}`, tone: "same" };
  const diff = now - base.price;
  const est = base.verified ? "" : " (담을 때는 예상 금액)";
  if (Math.abs(diff) < MIN_DIFF) return { name, text: `담을 때와 같아요 · ${won(now)}${when}${est}`, tone: "same" };
  return { name, text: `${won(Math.abs(diff))} ${diff < 0 ? "내렸어요" : "올랐어요"} · 지금 ${won(now)}${when}${est}`, tone: diff < 0 ? "down" : "up" };
}

// 마이 여행 아래: '이 조건으로 가격 다시 보기' + '공유 링크 복사'
export function TripActions<T extends TripItem>({ items, place, checkIn, checkOut, adults }: { items: T[]; place: string; checkIn: string; checkOut: string; adults: number }) {
  const [state, setState] = useState<"idle" | "loading" | { lines: Line[] }>("idle");
  const [copied, setCopied] = useState<string | null>(null);

  async function again() {
    setState("loading");
    let failed = 0;
    const lines = await Promise.all(
      items.map(async (s): Promise<Line> => {
        const base = savedBaseFor(s.hotel.token, s.query);
        const rows = await recheck(s.hotel.token, s.hotel.name, s.query);
        if (rows === null) failed++;
        return { token: s.hotel.token, ...recheckLine(s.hotel.name, base, rows, Date.now()) };
      }),
    );
    refreshSummary(items.length, items.length - failed, failed); // 몇 곳 요청해 몇 곳 성공/실패 (2026-12-07 수정 2-6)
    setState({ lines });
  }

  async function share() {
    const g = items[0]?.query;
    const t: Shared = {
      place,
      checkIn,
      checkOut,
      adults,
      rooms: g?.rooms,
      childAges: g?.childAges,
      hotels: items.map((s) => {
        const p = shownPrice(s.hotel, s.query);
        return { token: s.hotel.token, name: s.hotel.name, price: p.none ? null : p.value, verified: p.verified };
      }),
    };
    const url = `${window.location.origin}${sharePath(t)}`;
    try {
      if (navigator.share) await navigator.share({ title: `${place} 여행`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied("링크를 복사했어요");
      }
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="tb-trip-actions">
      <div className="tb-trip-actions-row">
        <button type="button" className="tb-btn" onClick={again} disabled={state === "loading"}>
          {state === "loading" ? "가격 확인 중…" : "이 조건으로 가격 다시 보기"}
        </button>
        <button type="button" className="tb-btn ghost" onClick={share}>
          공유 링크
        </button>
      </div>
      {state === "loading" && (
        <p className="tb-checking" role="status">
          <i aria-hidden /> 예약처 가격을 확인하는 중
        </p>
      )}
      {typeof state === "object" && (
        <ul className="tb-recheck" role="status">
          {state.lines.map((l) => (
            <li key={l.token}>
              <strong>{l.name}</strong>
              <span className={`tb-pchg ${l.tone}`}>{l.text}</span>
            </li>
          ))}
        </ul>
      )}
      {copied && <p className="tb-trip-msg" role="status">{copied}</p>}
    </div>
  );
}

// 공유 링크(/trips?trip=…)로 들어왔을 때 내 여행 맨 위에 보이는 여행. 로그인 없이 주소에 담긴 값만 쓴다
export function SharedTripView({ code }: { code: string | null }) {
  const t = decodeTrip(code);
  const [rows, setRows] = useState<Record<string, SellerRow[] | null> | null>(null);
  const [loading, setLoading] = useState(false);
  if (!t) return null;
  const q: StayQuery = { place: t.place, checkIn: t.checkIn, checkOut: t.checkOut, adults: t.adults, rooms: t.rooms, childAges: t.childAges, budget: 0, taste: "" };
  const nights = nightsOf(q);

  async function again() {
    setLoading(true);
    const out: Record<string, SellerRow[] | null> = {};
    await Promise.all(t!.hotels.map(async (h) => (out[h.token] = await recheck(h.token, h.name, q))));
    setRows(out);
    setLoading(false);
  }

  return (
    <section className="tb-trip tb-shared" aria-label="공유받은 여행">
      <header className="tb-trip-head">
        <div>
          <strong>공유받은 여행 · {t.place}</strong>
          <span>
            {md(t.checkIn)} – {md(t.checkOut)} · {nights}박 · {guestText(q)}
          </span>
        </div>
      </header>
      <ul className="tb-shared-list">
        {t.hotels.map((h) => {
          const r = rows?.[h.token];
          const now = r?.[0];
          const diff = now && h.price !== null && h.verified ? now.cost - h.price : null;
          return (
            <li key={h.token}>
              <strong>{h.name}</strong>
              <small>
                공유할 때 {h.price !== null ? `${won(h.price)}${h.verified ? "" : " (예상)"}` : "금액 없음"}
              </small>
              {rows && (
                <span className="tb-shared-now">
                  {now ? (
                    <>
                      <b>
                        지금 {won(now.cost)} · {sellerDef(now.key).ko}
                      </b>
                      {diff !== null && Math.abs(diff) >= MIN_DIFF && <em className={`tb-pchg${diff < 0 ? " down" : " up"}`}>{changeText(diff).replace("담을 때보다", "공유할 때보다")}</em>}
                      <a className="tb-book" data-out="stay" href={now.href} target="_blank" rel={linkRel(now.key)}>
                        {sellerDef(now.key).ko}에서 보기 <IconOut />
                      </a>
                    </>
                  ) : r ? (
                    <small>지금 확인한 예약처 가격이 없어요</small>
                  ) : (
                    <small>지금 확인하지 못했어요</small>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {loading && (
        <p className="tb-checking" role="status">
          <i aria-hidden /> 예약처 가격을 확인하는 중
        </p>
      )}
      <div className="tb-trip-actions-row">
        <button type="button" className="tb-btn" onClick={again} disabled={loading}>
          이 조건으로 가격 다시 보기
        </button>
        <a className="tb-btn ghost" href={stayHref(q)}>
          이 조건으로 숙소 찾기
        </a>
      </div>
      <p className="tb-note">가격은 확인한 시각 기준이라 바뀔 수 있어요. 최종 금액은 예약 사이트 결제 화면에서 확인해 주세요.</p>
    </section>
  );
}
