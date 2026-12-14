"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flightLink, type FlightOption } from "@/lib/flights";
import { hhmm, paxOf, paxText, won, type FlightQuery } from "@/lib/trip";
import { cityForCode, loadAirports } from "@/lib/airports";
import { applyFlightFilter, EMPTY_FLIGHT_FILTER, flightFacets, flightFilterCount, type Facet, type FlightFacets, type FlightFilter } from "@/lib/flight-filters";
import { flightLow } from "@/lib/flight-reason";
import { departTag, SHORT_GAP_MIN, sortSummary, strictLowest, vsFirst } from "@/lib/flight-tags";
import { endDot } from "@/lib/stay-reason";
import { dayShift, durText, legDate, perPerson, stopText, waitLines, waits } from "@/lib/flight-legs";
import { searchFlightReturns } from "./api";
import { IconBack, IconOut } from "./icons";
import { AiSortInfo } from "./AiSortInfo";
import { AiOffNote } from "./AiOffNote";
import { SortInfo } from "./SortInfo";
import { Sheet } from "./Sheet";

export type FlightData = { query: FlightQuery; options: FlightOption[]; picks: { n: number; reason: string }[]; insights?: FlightInsights };

import { FlightTrend, type FlightInsights } from "./FlightTrend";
import { checkedText } from "@/lib/checked-at";

export { flightLink };

// 오는 편 후보: 가는 편 토큰마다 한 번만 찾고, 같은 카드·상세가 함께 쓴다.
// 미리 부르는 건 AI 3편과 목록 위 4편뿐. 5초가 지나도 안 오면 'slow'로 바꿔 '다시 불러오기'를 보여 준다 (요청은 그대로 기다려, 늦게 오면 그때 보인다)
type RetState = { status: "loading" } | { status: "slow" } | { status: "done"; list: FlightOption[] } | { status: "fail" };
const RET = new Map<string, RetState>();
const retSubs = new Set<() => void>();
const retEmit = () => retSubs.forEach((f) => f());
const RET_SLOW_MS = 5000;
function loadReturns(q: FlightQuery, token: string, again = false) {
  const now = RET.get(token);
  if (now && !(again && (now.status === "fail" || now.status === "slow"))) return;
  RET.set(token, { status: "loading" });
  retEmit();
  const slow = setTimeout(() => {
    if (RET.get(token)?.status !== "loading") return;
    RET.set(token, { status: "slow" });
    retEmit();
  }, RET_SLOW_MS);
  searchFlightReturns(q, token).then((r) => {
    clearTimeout(slow);
    if (RET.get(token)?.status === "done") return;
    RET.set(token, r.ok ? { status: "done", list: r.data.options } : { status: "fail" });
    retEmit();
  });
}
function useReturns(token?: string): RetState | undefined {
  return useSyncExternalStore(
    (f) => {
      retSubs.add(f);
      return () => void retSubs.delete(f);
    },
    () => (token ? RET.get(token) : undefined),
    () => undefined,
  );
}

// 도착이 출발 다음 날이면 도착 시각 옆 작은 '+1' (읽기 프로그램에는 '다음 날 도착')
function Plus1({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <em className="tb-plus1">
      <span aria-hidden>+{n}</span>
      <span className="tb-sr">{n === 1 ? "다음 날 도착" : `${n}일 뒤 도착`}</span>
    </em>
  );
}

// 한 방향 줄: 날짜 · 출발 → 도착 (+1) · 공항 · 시간 · 직항/경유 · 항공사
const apt = (cityOf: (c: string) => string, code: string) => (cityOf(code) === code ? code : `${cityOf(code)} (${code})`);

function Leg({ label, o, cityOf }: { label: string; o: FlightOption; cityOf: (c: string) => string }) {
  const shift = dayShift(o.departTime, o.arriveTime);
  return (
    <span className="tb-leg">
      <span className="tb-leg-head">
        <b>{label}</b>
        {legDate(o.departTime)}
        {departTag(o.departTime) && <em className="tb-ftime-tag">{departTag(o.departTime)}</em>}
        <span className="tb-leg-air">{o.airlines.join(" · ")}</span>
      </span>
      <span className="tb-ftimes">
        <span>
          <strong>{hhmm(o.departTime)}</strong>
          <span className="tb-apt">{apt(cityOf, o.fromId)}</span>
        </span>
        <span className="tb-fline">
          <span>{durText(o.minutes)}</span>
          <i aria-hidden />
          <span>{o.stops.length ? `경유 ${o.stops.length}회 (${o.stops.join(", ")})` : "직항"}</span>
        </span>
        <span>
          <strong>
            {hhmm(o.arriveTime)}
            <Plus1 n={shift} />
          </strong>
          <span className="tb-apt">{apt(cityOf, o.toId)}</span>
        </span>
      </span>
      {/* 모바일: 경유지마다 대기 시간 한 줄 (6시간 넘으면 주황, 밤을 보내면 한마디 더) */}
      {waitLines(o, cityOf).map((w, i) => (
        <span key={i} className={`tb-leg-wait${w.long ? " long" : ""}`}>
          {w.text}
          {w.night ? " · 공항에서 밤을 보내요" : ""}
        </span>
      ))}
    </span>
  );
}

function PriceLines({ o, q }: { o: FlightOption; q: FlightQuery }) {
  const avg = perPerson(o.price, paxOf(q));
  return (
    <span className="tb-fprice">
      <small>
        {paxOf(q)}명 {q.ret ? "왕복" : "편도"} 예상 총액
      </small>
      <strong>{won(o.price)}</strong>
      {avg !== null && <small>1인 평균 {won(avg)}</small>}
    </span>
  );
}

// v4 10번 카드 → P0-4: 왕복은 '가는 편 / 오는 편' 두 줄. 누르면 상세 시트
// eager: 오는 편을 바로 불러 둘 카드 (AI 3편, 목록 위 4편). 나머지는 '오는 편 불러오기'를 누르거나 상세를 열 때 부른다
export function FlightCard({ o, q, reason, rank, tag, eager, first }: { o: FlightOption; q: FlightQuery; reason?: string; rank?: number; tag?: string; eager?: boolean; first?: FlightOption }) {
  const [open, setOpen] = useState(false);
  const vs = useVsFirst(first, o, q);
  const ret = useReturns(q.ret ? o.token : undefined);
  const back = ret?.status === "done" ? ret.list[0] : undefined;
  const cityOf = useCityOf();
  useEffect(() => {
    if (eager && q.ret && o.token) loadReturns(q, o.token);
  }, [eager, q.ret, o.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = ret?.status === "loading";
  // '오는 편은 상세에서 확인'은 오는 편 세부 정보가 실제로 없을 때만 (토큰 없음 · 조회했는데 0편).
  // 아직 안 부른 카드는 '오는 편 불러오기', 실패·5초 넘음은 '다시 불러오기'로 구분한다 (2026-12-07 수정 2-2)
  const noBack = !back && (!o.token || (ret?.status === "done" && !ret.list.length));
  const backMsg = noBack ? "오는 편은 상세에서 확인해요" : loading || ret?.status === "slow" ? "오는 편 불러오는 중" : ret?.status === "fail" ? "오는 편을 불러오지 못했어요" : "오는 편은 아래 '오는 편 불러오기'로 볼 수 있어요";
  const canLoad = q.ret && !!o.token && (!ret || ret.status === "fail" || ret.status === "slow");
  return (
    <div className={`tb-fcard${reason ? " ai" : ""}`}>
      {(reason || tag) && (
        <div className={`tb-fcard-band${reason ? " ai-band" : ""}`}>
          {rank ? <b>{rank}</b> : null}
          <span>
            {reason ? endDot(reason) : tag}
            {vs && <small className="tb-fvs">{vs}</small>}
          </span>
        </div>
      )}
      <button type="button" className="tb-fcard-body" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${o.airlines.join(", ")} ${hhmm(o.departTime)} 출발 항공편 상세 보기`}>
        <Leg label={q.ret ? "가는 편" : "편도"} o={o} cityOf={cityOf} />
        {q.ret &&
          (back ? (
            <Leg label="오는 편" o={back} cityOf={cityOf} />
          ) : (
            <span className="tb-leg tb-leg-none wait">
              <span className="tb-leg-head">
                <b>오는 편</b>
                {legDate(`${q.ret} `)}
              </span>
              <span className="tb-leg-msg">{backMsg}</span>
            </span>
          ))}
        <span className="tb-fcard-foot">
          <span className="tb-fmore">상세 보기</span>
          {/* 카드 금액은 이번 검색 응답의 왕복 총액 (가격 흐름·필터 '…원부터'·AI 추천 카드와 같은 값). 오는 편 조회 금액은 상세의 후보마다 따로 보여 준다 */}
          <PriceLines o={o} q={q} />
        </span>
      </button>
      <div className="tb-fbook-row">
        <a className="tb-fbook" data-out="flight" href={flightLink(q)} target="_blank" rel="noopener noreferrer">
          트립닷컴에서 이 날짜 보기 <IconOut />
        </a>
        {canLoad && (
          <button type="button" className="tb-ret-again" onClick={() => loadReturns(q, o.token!, true)}>
            {ret ? "다시 불러오기" : "오는 편 불러오기"}
          </button>
        )}
      </div>
      <FlightDetail open={open} o={o} q={q} onClose={() => setOpen(false)} />
    </div>
  );
}

// 구간별 편명·공항·시간, 경유 공항과 대기 시간
function Segments({ o }: { o: FlightOption }) {
  const w = waits(o);
  return (
    <ol className="tb-segs">
      {o.segments.map((s, i) => (
        <li key={i}>
          <div className="tb-seg-no">
            {[s.airline, s.flightNo].filter(Boolean).join(" ")}
            {s.plane && <span> · {s.plane}</span>}
          </div>
          <div className="tb-seg-row">
            <strong>{hhmm(s.departTime)}</strong>
            <span>
              {s.fromName || s.fromId} ({s.fromId})
            </span>
          </div>
          <div className="tb-seg-dur">{durText(s.minutes)}</div>
          <div className="tb-seg-row">
            <strong>
              {hhmm(s.arriveTime)}
              <Plus1 n={dayShift(s.departTime, s.arriveTime)} />
            </strong>
            <span>
              {s.toName || s.toId} ({s.toId})
            </span>
          </div>
          {w[i] && (
            <div className="tb-seg-wait">
              {w[i].at.toName || w[i].at.toId} ({w[i].at.toId})에서 {w[i].mins ? `${durText(w[i].mins)} 기다려요` : "갈아타요"}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function LegDetail({ label, o }: { label: string; o: FlightOption }) {
  return (
    <section className="tb-fd-leg">
      <h3>
        {label} <span>{legDate(o.departTime)} · {durText(o.minutes)} · {stopText(o)}</span>
      </h3>
      <Segments o={o} />
    </section>
  );
}

export function FlightDetail({ open, o, q, onClose }: { open: boolean; o: FlightOption; q: FlightQuery; onClose: () => void }) {
  const ret = useReturns(q.ret ? o.token : undefined);
  useEffect(() => {
    if (open && q.ret && o.token) loadReturns(q, o.token, true);
  }, [open, q, o.token]);
  const backs = ret?.status === "done" ? ret.list.slice(0, 3) : [];
  return (
    <Sheet open={open} onClose={onClose} label="항공편 상세" tall>
      <div className="tb-fd">
        <h2 className="tb-fd-title">
          {o.fromId} → {o.toId} {q.ret ? "왕복" : "편도"}
        </h2>
        <LegDetail label={q.ret ? "가는 편" : "편도"} o={o} />
        {q.ret && (
          <section className="tb-fd-leg">
            <h3>
              오는 편 <span>{legDate(`${q.ret} `)}</span>
            </h3>
            {(ret?.status === "loading" || ret?.status === "slow") && <p className="tb-checking">오는 편을 찾는 중이에요</p>}
            {(!o.token || ret?.status === "fail" || (ret?.status === "done" && !backs.length)) && <p className="tb-fd-note">오는 편은 트립닷컴에서 확인해 주세요</p>}
            {backs.map((b, i) => (
              <div key={i} className="tb-fd-back">
                <div className="tb-fd-back-top">
                  <span>
                    {i === 0 ? "가장 낮은 조합" : `후보 ${i + 1}`} · {b.airlines.join(" · ")}
                  </span>
                  <PriceLines o={b} q={q} />
                </div>
                <Segments o={b} />
              </div>
            ))}
          </section>
        )}
        <section className="tb-fd-leg">
          <h3>수하물</h3>
          <p className="tb-fd-note">수하물 정보는 아직 없어요. 예약 전에 항공사나 예약 사이트에서 확인해 주세요.</p>
        </section>
      </div>
      <div className="tb-save-bar">
        <div className="tb-book-bar tb-fd-bar">
          <PriceLines o={o} q={q} />
          <a className="tb-book-bar-go" data-out="flight" href={flightLink(q)} target="_blank" rel="noopener noreferrer">
            트립닷컴에서 보기 <IconOut />
          </a>
        </div>
      </div>
    </Sheet>
  );
}

type Sort = "ai" | "price" | "early" | "short";
const SORTS: { id: Sort; label: string }[] = [
  { id: "ai", label: "관련도순" }, // 검색 결과가 온 순서 그대로 (AI 추천 3편은 띠·카드 위 줄로 따로 보여 준다)
  { id: "price", label: "낮은 가격순" },
  { id: "early", label: "이른 출발순" },
  { id: "short", label: "짧은 비행순" },
];
const md = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
const placeOf = (label: string) => label.replace(/\s*\([A-Z]{3}\)\s*$/, "");

// 공항 코드 → 도시 이름 ("ICN" → "인천"). 목록을 받기 전에는 코드 그대로
function useCityOf() {
  const [d, setD] = useState<Awaited<ReturnType<typeof loadAirports>> | null>(null);
  useEffect(() => {
    loadAirports().then(setD, () => {});
  }, []);
  return useCallback((code: string) => (d ? cityForCode(d, code) : code), [d]);
}

function FacetList({ title, items, on, toggle }: { title: string; items: Facet[]; on: string[]; toggle: (id: string) => void }) {
  if (items.length < 2 && !on.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      {items.map((x) => (
        <button key={x.id} type="button" className="tb-fopt" aria-pressed={on.includes(x.id)} onClick={() => toggle(x.id)}>
          <span>
            {x.label} <small>{x.count}편</small>
            {x.low !== null && <small className="tb-fopt-low">{won(x.low)}부터</small>}
          </span>
          <i aria-hidden />
        </button>
      ))}
    </section>
  );
}

function FlightFilterPanel({ c, f, set }: { c: FlightFacets; f: FlightFilter; set: (f: FlightFilter) => void }) {
  const tog = (k: keyof FlightFilter) => (id: string) => set({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id] });
  return (
    <div className="tb-fpanel">
      <FacetList title="경유" items={c.stops} on={f.stops} toggle={tog("stops")} />
      <FacetList title="출발 시간 (가는 편)" items={c.times} on={f.times} toggle={tog("times")} />
      <FacetList title="도착 공항" items={c.arr} on={f.arr} toggle={tog("arr")} />
      <FacetList title="항공사" items={c.airlines} on={f.airlines} toggle={tog("airlines")} />
    </div>
  );
}

// 항공권 결과 목록 (v7 05와 같은 틀). AI가 먼저 본 3편이 맨 위.
// P1-5: PC(1280px 이상)는 왼쪽에 정렬·필터, 휴대폰은 '필터' 버튼 → 시트. 필터 항목마다 편 수와 가장 낮은 총액
// 휴대폰: 목록 위 높이 고정 'AI 추천 3편' 띠. AI 응답 전에는 같은 높이의 회색 자리만
function FlightTop3({ list, reasons, pending, q, off }: { list: FlightOption[]; reasons: Map<FlightOption, { reason: string; rank: number }>; pending: boolean; q: FlightQuery; off?: boolean }) {
  const cityOf = useCityOf();
  if (!pending && !list.length) return null;
  return (
    <section className="tb-top3 flight" aria-label={off ? "확인한 낮은 가격 3편" : "AI 추천 3편"} aria-busy={pending}>
      <div className="tb-top3-head">
        <h2>{off ? "확인한 낮은 가격 3편" : "AI 추천 3편"}</h2>
        {!off && <AiSortInfo kind="flight" />}
      </div>
      <div className="tb-top3-row">
        {pending
          ? [0, 1, 2].map((i) => <div key={i} className="tb-top3-card skel" aria-hidden />)
          : list.map((o, i) => (
              <Top3Flight key={i} o={o} i={i} first={off || i === 0 ? undefined : list[0]} q={q} cityOf={cityOf} why={!off ? reasons.get(o)?.reason : undefined} />
            ))}
      </div>
    </section>
  );
}

function Top3Flight({ o, i, first, q, cityOf, why }: { o: FlightOption; i: number; first?: FlightOption; q: FlightQuery; cityOf: (c: string) => string; why?: string }) {
  const vs = useVsFirst(first, o, q);
  const dt = departTag(o.departTime);
  return (
              <div className="tb-top3-card">
                <span className="tb-top3-rank">
                  {i + 1}위 · {o.airlines.join(", ")}
                </span>
                <strong>
                  {hhmm(o.departTime)} {cityOf(o.fromId)} → {hhmm(o.arriveTime)}
                  <Plus1 n={dayShift(o.departTime, o.arriveTime)} /> {cityOf(o.toId)}
                </strong>
                {dt && <em className="tb-ftime-tag">{dt}</em>}
                <span className="tb-top3-price">
                  <b>{won(o.price)}</b>
                  <small> · {paxOf(q)}명 {q.ret ? "왕복" : "편도"}</small>
                </span>
                {vs && <small className="tb-fvs">{vs}</small>}
                {why && <span className="tb-top3-why">{endDot(why)}</span>}
              </div>
  );
}

// PC: '가격 흐름' 바로 아래 'AI 추천 3편' 한 묶음 (2026-11-30). 한 편당 한 줄:
// 번호 · 항공사 · 출발→도착 시각 · 가는 편/오는 편 요약 · N명 왕복 예상 총액 · 상세 보기.
// 꼬리표('가장 낮은 가격'·'가장 짧은 비행')는 이번 응답 전체 항공편으로 계산해 사실일 때만 붙인다.
// 오는 편 정보가 없으면 지어내지 않고 '오는 편은 상세에서 확인'. 오는 편 조회는 원래 AI 3편에 하던 것 그대로 (추가 호출 없음)
export function pickTags(o: FlightOption, all: FlightOption[], round: boolean): string[] {
  const out: string[] = [];
  // '가장' 꼬리표는 전체 목록에서 단독 1등일 때만. 짧은 비행은 2등보다 15분 이상 짧을 때만 (2026-12-02 Part 2-14)
  if (strictLowest(all.map((x) => x.price), o.price, 1)) out.push("가장 낮은 가격");
  if (strictLowest(all.map((x) => x.minutes), o.minutes, SHORT_GAP_MIN)) out.push(round ? "가는 편 가장 짧은 비행" : "가장 짧은 비행");
  return out;
}

// 추천 2·3번: 1번보다 비싸지만 더 짧으면 '1번보다 +N원 · N분 짧음' (오는 편 소요 시간을 둘 다 알면 왕복 합산)
function useVsFirst(first: FlightOption | undefined, o: FlightOption, q: FlightQuery): string | null {
  const r1 = useReturns(q.ret && first ? first.token : undefined);
  const r2 = useReturns(q.ret ? o.token : undefined);
  if (!first) return null;
  const b1 = r1?.status === "done" ? r1.list[0]?.minutes : undefined;
  const b2 = r2?.status === "done" ? r2.list[0]?.minutes : undefined;
  return vsFirst(first, o, !!q.ret, b1, b2);
}

function FlightPickRow({ o, q, rank, all, first }: { o: FlightOption; q: FlightQuery; rank: number; all: FlightOption[]; first?: FlightOption }) {
  const [open, setOpen] = useState(false);
  const ret = useReturns(q.ret ? o.token : undefined);
  const back = ret?.status === "done" ? ret.list[0] : undefined;
  const tags = pickTags(o, all, !!q.ret);
  const vs = useVsFirst(first, o, q);
  const dt = departTag(o.departTime);
  const backDt = back ? departTag(back.departTime) : "";
  // AI 3편은 오는 편을 바로 불러 둔다 (목록 카드의 eager와 같은 조회 · 같은 토큰이면 한 번만)
  useEffect(() => {
    if (q.ret && o.token) loadReturns(q, o.token);
  }, [q.ret, o.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // 가는 편과 오는 편 항공사가 다르면 '에어서울 · 제주항공'처럼 둘 다
  const airs = [...new Set([...o.airlines, ...(back?.airlines ?? [])])];
  return (
    <li className="tb-fpick">
      <span className="tb-fpick-n" aria-hidden>{rank}</span>
      <span className="tb-fpick-air">
        <b>{airs.join(" · ")}</b>
        {(tags.length > 0 || dt) && (
          <span className="tb-fpick-tags">
            {tags.map((t) => (
              <em key={t}>{t}</em>
            ))}
            {dt && <em className="tb-ftime-tag">{dt}</em>}
          </span>
        )}
        {vs && <small className="tb-fvs">{vs}</small>}
      </span>
      <span className="tb-fpick-time">
        <b>
          {hhmm(o.departTime)} → {hhmm(o.arriveTime)}
          <Plus1 n={dayShift(o.departTime, o.arriveTime)} />
        </b>
        <small>{legDate(o.departTime)}</small>
      </span>
      <span className="tb-fpick-legs">
        <small>
          {q.ret ? "가는 편" : "편도"} {stopText(o)} · {durText(o.minutes)}
        </small>
        {q.ret && (
          <small>
            {back ? (
              <>
                오는 편 {back.airlines.join(" · ")} {hhmm(back.departTime)} → {hhmm(back.arriveTime)}
                <Plus1 n={dayShift(back.departTime, back.arriveTime)} /> · {stopText(back)} · {durText(back.minutes)}
                {backDt && <em className="tb-ftime-tag">{backDt}</em>}
              </>
            ) : !o.token || (ret?.status === "done" && !ret.list.length) ? (
              // 응답에 오는 편 세부 정보가 실제로 없을 때만
              "오는 편은 상세에서 확인"
            ) : ret?.status === "fail" ? (
              "오는 편을 불러오지 못했어요 · 상세에서 다시 확인"
            ) : (
              "오는 편 불러오는 중"
            )}
          </small>
        )}
      </span>
      <span className="tb-fpick-price">
        <small>
          {paxOf(q)}명 {q.ret ? "왕복" : "편도"} 예상 총액
        </small>
        <b>{won(o.price)}</b>
      </span>
      <button type="button" className="tb-fpick-go" onClick={() => setOpen(true)} aria-haspopup="dialog">
        상세 보기
      </button>
      <FlightDetail open={open} o={o} q={q} onClose={() => setOpen(false)} />
    </li>
  );
}

function FlightPicks({ list, all, pending, q, off, total, onAll }: { list: FlightOption[]; all: FlightOption[]; pending: boolean; q: FlightQuery; off?: boolean; total: number; onAll: () => void }) {
  if (!pending && !list.length) return null;
  return (
    <section className="tb-fpicks" aria-label={off ? "확인한 낮은 가격 3편" : "AI 추천 3편"} aria-busy={pending}>
      <div className="tb-fpicks-head">
        <h2>{off ? "확인한 낮은 가격 3편" : "AI 추천 3편"}</h2>
        {!off && <AiSortInfo kind="flight" />}
      </div>
      <ol className="tb-fpicks-list">
        {pending ? [0, 1, 2].map((i) => <li key={i} className="tb-fpick skel" aria-hidden />) : list.map((o, i) => <FlightPickRow key={`${o.departTime}-${o.price}-${i}`} o={o} q={q} rank={i + 1} all={all} first={off || i === 0 ? undefined : list[0]} />)}
      </ol>
      <button type="button" className="tb-fpicks-all" onClick={onAll}>
        전체 {total}편 보기 ↓
      </button>
    </section>
  );
}

// initFilter: 홈 입력 시트에서 고른 빠른 조건 (처음 한 번만)
export function FlightBrowser({ data, aiPending, aiOff, onAiRetry, onBack, bare, notice, initFilter }: { data: FlightData; aiPending?: boolean; aiOff?: boolean; onAiRetry?: () => void; onBack: () => void; bare?: boolean; notice?: string; initFilter?: FlightFilter }) {
  const { query: q, options, picks } = data;
  const [f, setF] = useState<FlightFilter>(initFilter ?? EMPTY_FLIGHT_FILTER);
  const [draft, setDraft] = useState<FlightFilter>(initFilter ?? EMPTY_FLIGHT_FILTER);
  const [sheet, setSheet] = useState(false);
  const [sort, setSort] = useState<Sort>("ai");
  const cityOf = useCityOf();
  const side = !bare;
  // AI 응답 전에는 어떤 카드에도 AI 순위·이유를 달지 않는다 (임시로 달았다 옮겨 가며 화면이 흔들리지 않게)
  const aiPicks = aiPending ? [] : picks;
  // aiOff: AI가 실패해 낮은 가격순 3편만 띠에 둔다 (카드에는 AI 순위·이유를 달지 않는다)
  const bandWhy = useMemo(() => new Map(aiPicks.map((p, i) => [options[p.n - 1], { reason: p.reason, rank: i + 1 }])), [aiPicks, options]);
  const top3 = aiPicks.slice(0, 3).map((p) => options[p.n - 1]).filter(Boolean);
  // 왕복이면 AI 3편(띠)의 오는 편을 결과가 오자마자 찾아 둔다. 카드는 목록 위 4편만 (eager)
  const top3Key = top3.map((o) => o.token ?? "").join(",");
  useEffect(() => {
    if (q.ret) top3.forEach((o) => o.token && loadReturns(q, o.token));
  }, [top3Key, q.ret]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets = useMemo(() => flightFacets(options, f, cityOf), [options, f, cityOf]);
  const draftFacets = useMemo(() => flightFacets(options, draft, cityOf), [options, draft, cityOf]);
  const shown = useMemo(() => {
    const list = applyFlightFilter(options, f);
    if (sort === "early") return [...list].sort((a, b) => a.departTime.localeCompare(b.departTime));
    if (sort === "short") return [...list].sort((a, b) => a.minutes - b.minutes);
    if (sort === "ai") return list; // 관련도순: 받은 순서 그대로라 AI 결과가 와도 자리가 바뀌지 않는다
    return [...list].sort((a, b) => a.price - b.price);
  }, [options, f, sort]);
  // 가격 흐름·'가장 낮아요' 꼬리표·필터 '…원부터'·AI 추천 카드·목록 카드가 모두 이번 검색 응답의 o.price(왕복 합산 총액, 같은 인원)를 쓴다
  const low = flightLow(options);
  const summaries = useMemo(() => Object.fromEntries(SORTS.map((s) => [s.id, sortSummary(options, s.id)])) as Record<Sort, string | null>, [options]);
  const lowOnce = strictLowest(options.map((o) => o.price), low, 1); // '가장' 꼬리표는 단독 1등일 때만
  const n = flightFilterCount(f);
  const listRef = useRef<HTMLDivElement>(null);

  return (
    <div className="tb-results">
      <div className={bare ? "tb-results-head bare" : "tb-results-head"}>
        {bare ? (
          <h2 className="tb-list-title">
            {placeOf(q.toLabel || q.to)} 항공편 전체 {options.length}편
          </h2>
        ) : (
          <div className="tb-results-top">
            <button type="button" className="tb-ib" onClick={onBack} aria-label="검색으로 돌아가기">
              <IconBack size={20} />
            </button>
            <button type="button" className="tb-qpill" onClick={onBack}>
              <strong>
                {q.fromLabel || q.from} → {q.toLabel || q.to}
              </strong>
              <span>
                {md(q.depart)}
                {q.ret ? ` – ${md(q.ret)} 왕복` : " 편도"} · {paxText(q)}
              </span>
            </button>
          </div>
        )}
        {notice && (
          <p className="tb-fixnote" role="status">
            {notice}
          </p>
        )}
        <div className={side ? "tb-fbar-wrap has-side" : "tb-fbar-wrap"}>
          <div className="tb-chiprow">
            <button
              type="button"
              className="tb-chip line"
              aria-pressed={n > 0}
              onClick={() => {
                setDraft(f);
                setSheet(true);
              }}
            >
              필터{n ? ` ${n}` : ""}
            </button>
            {/* 정렬 버튼 두 줄: 아랫줄에 그 정렬 1위 편의 예상 총액 · 가는 편 소요 시간 (받은 전체 목록 기준, 2026-12-02 Part 2-14) */}
            {SORTS.map((s) => {
              const sum = summaries[s.id];
              return (
                <button key={s.id} type="button" className={`tb-chip${sum ? " two" : ""}`} aria-pressed={sort === s.id} onClick={() => setSort(s.id)} aria-label={sum ? `${s.label}, 1위 ${paxOf(q)}명 ${q.ret ? "왕복" : "편도"} 예상 총액 ${sum.replace(" · ", ", 가는 편 ")}` : undefined}>
                  <span>{s.label}</span>
                  {sum && <small aria-hidden>{sum}</small>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className={side ? "tb-results-body" : undefined}>
        {side && (
          <aside className="tb-filters" aria-label="정렬과 필터">
            <section>
              <h3>정렬 기준</h3>
              {SORTS.map((s) => (
                <button key={s.id} type="button" className="tb-fopt radio" aria-pressed={sort === s.id} onClick={() => setSort(s.id)}>
                  <span>
                    {s.label}
                    {summaries[s.id] && <small className="tb-sort-sum">{summaries[s.id]}</small>}
                  </span>
                  <i aria-hidden />
                </button>
              ))}
              <small className="tb-sort-sum-note">
                아랫줄: 1위 편의 {paxOf(q)}명 {q.ret ? "왕복" : "편도"} 예상 총액 · 가는 편 소요 시간
              </small>
              <SortInfo kind="flight" />
            </section>
            <FlightFilterPanel c={facets} f={f} set={setF} />
            {n > 0 && (
              <button type="button" className="tb-freset" onClick={() => setF(EMPTY_FLIGHT_FILTER)}>
                필터 모두 해제
              </button>
            )}
          </aside>
        )}
        <div className={side ? "tb-results-main" : undefined}>
          <p className="tb-results-note">
            항공편 {shown.length}편 · <span className="tb-pc-only">{aiPending ? "AI가 조건에 맞는 편을 살펴보는 중이에요" : aiOff ? `확인한 낮은 가격 ${Math.min(3, picks.length)}편을 위에 모았어요` : `AI 추천 ${Math.min(3, picks.length)}편을 위에 모았어요`} · </span>
            {paxOf(q)}명 {q.ret ? "왕복" : "편도"} 예상 총액(최종 금액은 결제 화면에서 확인)
            {data.insights?.checkedAt ? ` · ${checkedText(data.insights.checkedAt)}` : ""}
            {data.insights?.saved ? " · 지금은 새로 불러오지 못해 저장된 결과를 보여 드려요 (가격이 바뀌었을 수 있어요)" : ""}
          </p>
          <span className="tb-pc-only">{!aiOff && <AiSortInfo kind="flight" />}</span>
          {!bare && aiOff && !aiPending && <AiOffNote onRetry={onAiRetry} />}
          {!bare && <FlightTrend insights={data.insights} low={low} pax={paxOf(q)} round={!!q.ret} />}
          {!bare && <FlightTop3 list={top3} reasons={bandWhy} pending={!!aiPending} q={q} off={aiOff} />}
          {!bare && <FlightPicks list={top3} all={options} pending={!!aiPending} q={q} off={aiOff} total={shown.length} onAll={() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} />}
          {/* 전체 목록: AI 추천은 위 묶음에만 두고 카드마다 'AI 추천' 띠를 다시 달지 않는다 */}
          <div className="tb-rlist pad" ref={listRef}>
            {shown.map((o, i) => (
              <FlightCard key={`${o.departTime}-${o.airlines.join()}-${o.price}-${i}`} o={o} q={q} tag={o.price === low && lowOnce ? "찾은 항공편 중 가장 낮아요" : undefined} eager={i < 4} />
            ))}
            {!shown.length && <p className="tb-note">조건에 맞는 항공편이 없어요. 필터를 하나 풀어 보세요.</p>}
            <p className="tb-note">
              {q.ret ? "왕복 총액이에요. 카드를 누르면 오는 편 후보와 경유·편명을 볼 수 있어요. " : ""}
              가격은 예상 총액이에요. 세금·유류할증료를 포함한 최종 금액은 결제 화면에서 확인해 주세요. 위탁 수하물·좌석 지정 요금은 항공사와 예약처마다 달라 따로 붙을 수 있어요.
            </p>
          </div>
        </div>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} label="필터" tall side>
        <h2 className="tb-fsheet-title">필터</h2>
        <FlightFilterPanel c={draftFacets} f={draft} set={setDraft} />
        <div className="tb-ffoot">
          <button type="button" className="tb-btn" onClick={() => setDraft(EMPTY_FLIGHT_FILTER)}>
            해제하기
          </button>
          <button
            type="button"
            className="tb-cta"
            onClick={() => {
              setF(draft);
              setSheet(false);
            }}
          >
            {applyFlightFilter(options, draft).length}편 보기
          </button>
        </div>
      </Sheet>
    </div>
  );
}
