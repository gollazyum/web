"use client";

import { VibeTag } from "./VibeTag";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { HotelOption } from "@/lib/hotels";
import { isShownAmenity } from "@/lib/hotelText";
import { sellerDef } from "@/lib/hotel-sellers";
import { sellerCountText } from "./seller-count";
import { DealBadge } from "./DealBadge";
import { dealPctFor } from "@/lib/deal-pct";
import { rankNotes, stayFactLine, type RankNote } from "@/lib/stay-facts";
import { checkInput, priceState, type Checkpoints } from "@/lib/checkpoints";
import { CheckLine } from "./CheckBox";
import { useCheckpoints } from "./useCheckpoints";
import { activeCount, applyFilter, countFilters, EMPTY_FILTER, hasFreeCancel, type StayFilter } from "@/lib/stay-filters";
import { guestText, isPlainReason, nightsOf, roomsOf, stayTotal, won, type StayQuery } from "@/lib/trip";
import { partyFitText } from "@/lib/room-fit";
import { SIMILAR_EVENT, takeSimilar } from "./similar";
import { checkedText, staleText } from "@/lib/checked-at";
import { PriceTag } from "./PriceTag";
import { getVerified, shownPrice, useLazyPrice, usePriceVersion, useServerLastPrices, verifiedCost } from "./prices";
import { changeText, savedBaseFor } from "./saved-price";
import { savedDiff, useWatch, useWatchBusy } from "./PriceWatch";
import { AiSortInfo } from "./AiSortInfo";
import { AiOffNote } from "./AiOffNote";
import { SortInfo } from "./SortInfo";
import { FilterBar, FilterPanel, SORTS, type Sort } from "./StayFilters";
import { IconArrow, IconBack, IconHeart, IconSpark } from "./icons";
import { TasteRepick } from "./TasteRepick";
import { repickStays, type TasteChoice } from "@/lib/taste-repick";
import { cityAreaOf, inCityArea } from "@/lib/city-bounds";
import { endDot, partyReason } from "@/lib/stay-reason";

export type StayPick = { token: string; reason: string; tags?: string[] }; // tags: AI가 준 시설 태그 (이유 문장과 따로, 인원 구성에 맞는 것만)

type Props = {
  notice?: string; // 검색 칸 아래 한 줄 (예: 주소의 날짜를 고친 이유)
  query: StayQuery;
  options: HotelOption[];
  picks: StayPick[];
  aiPending: boolean;
  saved: Set<string>;
  onSave: (h: HotelOption) => void;
  onOpen: (h: HotelOption) => void; // 예약처별 총액 시트
  onBack: () => void;
  active?: string; // PC 패널에 열려 있는 숙소
  bare?: boolean; // 바텀시트 안: 위쪽 검색 줄 대신 제목만
  more?: "more" | "loading" | "error" | "end"; // 목록 끝에서 더 불러오기
  onMore?: () => void;
  onStars?: (stars: number[]) => void; // 고른 성급이 바뀌면 그 성급만 다시 찾는다
  aiOff?: boolean; // AI가 두 번 다 실패: 확인한 가격 기준 3곳 (AI 칩·이유 없이)
  onAiRetry?: () => void;
  initFilter?: StayFilter; // 홈 입력 시트에서 고른 빠른 조건 (처음 한 번만)
  onMap?: () => void; // [리스트 | 지도] 전환: 가격 핀 지도 열기 (지도는 이때만 불러온다)
  onTop?: (h: HotelOption) => void; // PC: 새 검색·정렬·필터로 목록 맨 위 숙소가 정해지면 오른쪽 패널도 그 숙소를 연다
  // PC 목록+큰 지도: 지금 목록(정렬·필터 적용)을 지도에 넘기고, 행에 마우스를 올리면 그 핀을 강조한다
  onShown?: (list: HotelOption[]) => void;
  onHover?: (token: string | null) => void;
  only?: Set<string> | null; // 지도 [이 지역에서 다시 검색]: 지도 범위 안 숙소만 (검색은 다시 하지 않는다)
  onAllArea?: () => void;
  viewSwitch?: React.ReactNode; // PC [목록 | 목록+지도 | 지도만]
};

const md = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;

// 평점(5점 만점) 한 단어
const ratingWord = (r: number) => (r >= 4.5 ? "최고" : r >= 4.2 ? "아주 좋음" : r >= 3.8 ? "좋음" : "보통");

// v7 05: 숙소 결과 목록. AI가 먼저 본 3곳에 이유를 한 줄씩, 지도는 두지 않는다.
// 필터: 휴대폰·좁은 PC는 위쪽 3버튼(조건 검색/요금/정렬 기준), 넓은 PC(1280px 이상)는 같은 항목을 왼쪽에 늘 보이게
export function StayList({ query, options, picks, aiPending, saved, onSave, onOpen, onBack, active, bare, more = "end", onMore, onStars, notice, aiOff, onAiRetry, initFilter, onMap, onTop, onShown, onHover, only, onAllArea, viewSwitch }: Props) {
  // 목록 끝이 화면에 가까워지면 다음 쪽을 부른다 (필터로 목록이 짧아져도 같은 기준)
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = endRef.current;
    if (!el || more !== "more" || !onMore) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && onMore(), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, onMore, options.length]);
  const nights = nightsOf(query);
  const side = !bare;
  const [sort, setSort] = useState<Sort>("ai");
  const [f, setF] = useState<StayFilter>(initFilter ?? EMPTY_FILTER);
  const starKey = [...f.stars].sort().join(",");
  // 시트의 '비슷한 숙소 보기': 같은 성급만 남기고 목록 맨 위로 (성급을 모르면 조건 없이 목록만)
  useEffect(() => {
    const take = () => {
      const n = takeSimilar();
      if (n === null) return;
      setF({ ...EMPTY_FILTER, stars: n ? [n] : [] });
      window.scrollTo({ top: 0 });
    };
    take();
    window.addEventListener(SIMILAR_EVENT, take);
    return () => window.removeEventListener(SIMILAR_EVENT, take);
  }, []);
  useEffect(() => {
    onStars?.(starKey ? starKey.split(",").map(Number) : []);
  }, [starKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // AI 응답 전에는 어떤 카드에도 'AI 추천'·순위·이유를 달지 않는다 (임시로 달았다 옮겨 가며 화면이 흔들리지 않게)
  // [내 취향 바꾸기]로 다시 고른 3곳 (받은 목록 안에서만, 유료 호출 0회). 새 검색이면 처음 추천으로 돌아간다
  const [mine, setMine] = useState<{ choice: TasteChoice; picks: { token: string; reason: string }[] } | null>(null);
  const qKey = `${query.place}|${query.checkIn}|${query.checkOut}|${query.adults}|${options[0]?.token ?? ""}`;
  useEffect(() => setMine(null), [qKey]);
  const aiPicks = mine ? mine.picks : aiPending ? [] : picks;
  // AI가 실패해 가격 기준으로 둔 3곳에는 'AI 추천' 칩·이유를 달지 않는다
  const reasons = useMemo(() => new Map(aiOff && !mine ? [] : aiPicks.map((p) => [p.token, partyReason(p.reason, (query.childAges ?? []).length)])), [aiPicks, aiOff, mine, query.childAges]);
  const pv = usePriceVersion(); // 예약처 시트·미리 조회로 맞춘 금액이 오면 다시 계산
  useServerLastPrices(options, query); // 이 기기에 확인가가 없으면 서버 기록의 마지막 확인가를 먼저 채운다
  // 정렬·요금 필터·'최저가' 배지는 예약처에서 확인한 금액만 쓴다 (확인 전 예상 금액은 쓰지 않는다)
  const cost = (h: HotelOption) => verifiedCost(h, query);
  const cheapest = useMemo(() => {
    const vals = options.map(cost).filter(Number.isFinite);
    if (!vals.length) return null;
    const min = Math.min(...vals);
    const hits = options.filter((h) => cost(h) === min);
    return hits.length === 1 ? hits[0].token : null;
  }, [options, pv]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => countFilters(options, cost, nights), [options, pv, nights]); // eslint-disable-line react-hooks/exhaustive-deps
  // AI 3곳: 왜 1·2·3위인지 + 확인하지 못한 조건 (받은 데이터끼리만 견준다)
  const notes = useMemo(() => {
    if (aiOff) return new Map<string, RankNote>();
    const top = aiPicks.slice(0, 3).map((p) => options.find((o) => o.token === p.token)).filter((h): h is HotelOption => !!h && !shownPrice(h, query).none);
    const ns = rankNotes(top, query.taste ?? "", top.map((h) => shownPrice(h, query)));
    return new Map(top.map((h, i) => [h.token, ns[i]]));
  }, [aiPicks, aiOff, options, pv, query]); // eslint-disable-line react-hooks/exhaustive-deps
  // 확인했더니 예약처가 0곳인 숙소는 추천 3곳에서 뺀다 (확인 전인 숙소는 예상가로 그대로 둔다)
  const top3 = useMemo(() => aiPicks.slice(0, 3).map((p) => options.find((o) => o.token === p.token)).filter((h): h is HotelOption => !!h && !shownPrice(h, query).none), [aiPicks, options, pv, query]); // eslint-disable-line react-hooks/exhaustive-deps
  // 솔직 체크포인트: 위 3곳만. AI가 실패한 화면이면 규칙으로만 만든다
  const checks = useCheckpoints(
    top3.map((h) => { const p = shownPrice(h, query); return { h, input: checkInput(h, query, { fc: p.fc, price: priceState(p) }) }; }),
    query,
    !aiPending,
    aiOff,
  );

  // 한 번 보여 준 카드 순서는 바꾸지 않는다 (P0-2). '관련도순'은 검색 결과가 온 순서 그대로라 AI 추천이 늦게 와도 자리가 그대로다.
  // 순서는 새 검색, 정렬·필터를 바꿀 때, 더 불러온 숙소가 붙을 때(뒤에만 붙는다)에만 바뀐다. 예약처 가격이 와도 자리는 그대로다
  const searchKey = `${query.place}|${query.checkIn}|${query.checkOut}|${guestText(query)}|${(query.childAges ?? []).join(".")}|${query.taste ?? ""}`;
  const prevOrder = useRef<{ key: string; order: string[] }>({ key: "", order: [] });
  const area = useMemo(() => cityAreaOf(query.place), [query.place]);

  const shown = useMemo(() => {
    let list = applyFilter(options, f, cost, nights);
    // 확인한 금액끼리만 줄 세우고, 확인 전인 숙소는 원래 순서대로 그 뒤에 둔다
    const byCost = (dir: 1 | -1) => (a: HotelOption, b: HotelOption) => {
      const x = cost(a);
      const y = cost(b);
      if (Number.isFinite(x) && Number.isFinite(y)) return (x - y) * dir;
      return Number(!Number.isFinite(x)) - Number(!Number.isFinite(y));
    };
    if (sort === "price") list = [...list].sort(byCost(1));
    else if (sort === "priceDesc") list = [...list].sort(byCost(-1));
    else if (sort === "stars") list = [...list].sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
    else if (sort === "rating") list = [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    // 예약처가 0곳으로 확인된 숙소는 맨 뒤로
    list = [...list].sort((a, b) => Number(shownPrice(a, query).none) - Number(shownPrice(b, query).none));
    // 같은 정렬·필터 안에서는 이미 보여 준 순서를 지킨다 (가격 확인으로 0곳이 된 숙소도 지금 자리에 둔다).
    // 새로 붙은 숙소만 뒤에 이어 붙인다
    const key = `${searchKey}|${sort}|${JSON.stringify(f)}`;
    const prev = prevOrder.current;
    if (prev.key === key) {
      const pos = new Map(prev.order.map((t, i) => [t, i]));
      list = [...list].sort((a, b) => (pos.get(a.token) ?? 1e6) - (pos.get(b.token) ?? 1e6));
    }
    // 관련도순: 검색 도시 경계 밖 숙소는 아래 '근처 지역 숙소'로 (각자 받은 순서 그대로). 더 불러온 쪽의 도시 안 숙소도 그 위에 선다
    if (sort === "ai" && area) list = [...list.filter((h) => inCityArea(area, h.gps)), ...list.filter((h) => !inCityArea(area, h.gps))];
    prevOrder.current = { key, order: list.map((h) => h.token) };
    return list;
  }, [options, f, sort, searchKey, pv]); // eslint-disable-line react-hooks/exhaustive-deps
  // 관련도순일 때 '근처 지역 숙소' 머리를 붙일 첫 숙소 (도시 안 숙소가 하나도 없으면 붙이지 않는다)
  const firstNearby = useMemo(() => {
    if (sort !== "ai" || !area) return null;
    const rows = only ? shown.filter((h) => only.has(h.token)) : shown;
    const i = rows.findIndex((h) => !inCityArea(area, h.gps));
    return i > 0 ? rows[i].token : null;
  }, [shown, sort, area, only]);
  // 지도에 넘길 목록 (지도 범위로 거르기 전: 지도 범위 밖 핀도 그대로 보여야 다시 넓혀 볼 수 있다)
  const shownSig = shown.map((h) => h.token).join();
  const shownRef = useRef(onShown);
  shownRef.current = onShown;
  useEffect(() => {
    shownRef.current?.(shown);
  }, [shownSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const rowsShown = only ? shown.filter((h) => only.has(h.token)) : shown;

  // PC 오른쪽 패널 = 지금 목록 맨 위 숙소 (첫 진입, 정렬·필터를 바꿀 때). 같은 조건 안에서 사람이 누른 숙소는 그대로 둔다
  const topKey = `${searchKey}|${sort}|${JSON.stringify(f)}`;
  const topFor = useRef("");
  const top = shown[0];
  useEffect(() => {
    if (!onTop || !top || topFor.current === topKey) return;
    topFor.current = topKey;
    onTop(top);
  }, [topKey, top, onTop]);

  return (
    <div className="tb-results">
      <div className={bare ? "tb-results-head bare" : "tb-results-head"}>
      {bare ? (
        <div className="tb-list-title-row">
          <h2 className="tb-list-title">
            {query.place} 전체 {options.length}곳
          </h2>
          {onMap && <ViewSwitch onMap={onMap} />}
        </div>
      ) : (
        <div className="tb-results-top">
          <button type="button" className="tb-ib" onClick={onBack} aria-label="검색으로 돌아가기">
            <IconBack size={20} />
          </button>
          <button type="button" className="tb-qpill" onClick={onBack}>
            <strong>{query.place}</strong>
            <span>
              {md(query.checkIn)} – {md(query.checkOut)} · {guestText(query)}
            </span>
          </button>
          {viewSwitch ?? (onMap && <ViewSwitch onMap={onMap} />)}
        </div>
      )}
      {notice && (
        <p className="tb-fixnote" role="status">
          {notice}
        </p>
      )}
      <div className={side ? "tb-fbar-wrap has-side" : "tb-fbar-wrap"}>
        <FilterBar c={counts} f={f} set={setF} sort={sort} setSort={setSort} nights={nights} onMap={viewSwitch ? undefined : onMap} />
      </div>
      </div>
      <div className={side ? "tb-results-body" : undefined}>
        {side && (
          <aside className="tb-filters" aria-label="정렬과 필터">
            <section>
              <h3>정렬 기준</h3>
              {SORTS.map((s) => (
                <button key={s.id} type="button" className="tb-fopt radio" aria-pressed={sort === s.id} onClick={() => setSort(s.id)}>
                  <span>{s.label}</span>
                  <i aria-hidden />
                </button>
              ))}
              <SortInfo kind="stay" />
            </section>
            <FilterPanel c={counts} f={f} set={setF} nights={nights} />
            {activeCount(f) > 0 && (
              <button type="button" className="tb-freset" onClick={() => setF(EMPTY_FILTER)}>
                필터 모두 해제
              </button>
            )}
          </aside>
        )}
        <div className={side ? "tb-results-main" : undefined}>
          {/* 목록 전체에 확인한 가격이 한 곳도 없을 때만 한 줄 안내 (한 곳이라도 확인되면 숨긴다) */}
          {options.length > 0 && !options.some((h) => shownPrice(h, query).verified) && (
            <p className="tb-recheck-note" role="status">
              지금은 예약처 가격을 다시 확인하고 있어요.
              <small>표시된 금액은 예상 {nights}박 총액이에요</small>
            </p>
          )}
          {!bare && aiOff && !aiPending && <AiOffNote onRetry={onAiRetry} />}
          {!bare && (
            <AiTop3
              hotels={top3}
              reasons={reasons}
              pending={aiPending && !mine}
              off={aiOff && !mine}
              query={query}
              onOpen={onOpen}
              taste={
                options.length > 3 && (!aiPending || mine) ? (
                  <TasteRepick
                    choice={mine?.choice ?? null}
                    onApply={(choice) => setMine({ choice, picks: repickStays(options, query, choice) })}
                    onReset={() => setMine(null)}
                  />
                ) : null
              }
            />
          )}
          {only && (
            <p className="tb-area-note" role="status">
              지도 범위 안 숙소 {rowsShown.length}곳만 보고 있어요
              {onAllArea && (
                <button type="button" className="tb-link" onClick={onAllArea}>
                  전체 {shown.length}곳 보기
                </button>
              )}
            </p>
          )}
          {/* 목록 맨 위 안내 한 줄 (2026-12-02 Part 2-6): 카드마다 되풀이하던 'N박 · 예약처 확인 전 금액'을 여기 한 번만. 추천이 0곳이면 앞 구절은 뺀다 */}
          <p className="tb-results-note">
            {/* 52차: 개수·기준 한 줄 + 표시 설명 한 줄로 나눠, 배지가 문장 가운데서 꺾이지 않게 */}
            <span className="tb-rn-head">
              {!aiPending && !aiOff && top3.length ? <>{rowsShown.length}곳 중 AI 추천 {top3.length}곳 · </> : null}
              {nights}박 총액 기준
            </span>
            <span className="tb-rn-legend">
              <span>
                <PriceTag est /> 예약처 확인 전 예상 총액
              </span>
              <span>
                <PriceTag est past /> 예전에 확인한 금액
              </span>
            </span>
          </p>
          {/* ⓘ 안내는 한 번만: 위 'AI 추천 3곳' 띠가 보이는 화면(휴대폰·PC 지도 화면)에서는 띠 머리에만 둔다 */}
          <span className="tb-pc-only tb-ainfo-dup">
            {!aiOff && <AiSortInfo kind="stay" />}
          </span>
          <div className="tb-rlist">
            {rowsShown.map((h) => (
              <Fragment key={h.token}>
              {firstNearby === h.token && (
                <h3 className="tb-nearby-head">
                  근처 지역 숙소 <small>{query.place} 경계 밖이에요</small>
                </h3>
              )}
              <StayRow
                key={h.token}
                onHover={onHover}
                h={h}
                query={query}
                reason={reasons.get(h.token)}
                note={notes.get(h.token)}
                check={checks.get(h.token)}
                cheapest={cheapest === h.token}
                saved={saved.has(h.token)}
                active={active === h.token}
                onSave={() => onSave(h)}
                onOpen={() => onOpen(h)}
              />
              </Fragment>
            ))}
            <div ref={endRef} className="tb-more" aria-live="polite">
              {more === "loading" ? (
                <>
                  <div className="tb-srow skel" />
                  <p>숙소를 더 불러오고 있어요…</p>
                </>
              ) : more === "error" ? (
                <button type="button" className="tb-btn" onClick={onMore}>
                  숙소 더 불러오기
                </button>
              ) : more === "end" && options.length > 0 ? (
                <p>받아 온 숙소를 모두 보여 드렸어요</p>
              ) : null}
            </div>
            {!shown.length && more !== "loading" && (
              <div className="tb-note">
                조건에 맞는 숙소가 없어요.{" "}
                <button type="button" className="tb-link" onClick={() => setF(EMPTY_FILTER)}>
                  필터 해제하기
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// [리스트 | 지도] 전환. 목록 화면에서는 '리스트'가 눌린 상태
function ViewSwitch({ onMap }: { onMap: () => void }) {
  return (
    <div className="tb-viewsw" role="group" aria-label="보기 방식">
      <button type="button" aria-pressed>
        리스트
      </button>
      <button type="button" aria-pressed={false} onClick={onMap}>
        지도
      </button>
    </div>
  );
}

// '평소보다 N% 저렴'(또는 '일반적인 가격 대비 N% 저렴')이 검색 결과에 같이 온 숙소만 배지로 (없으면 만들지 않는다)
// [2026-12-07] 비율은 지금 화면에 보이는 금액(확인가가 있으면 확인가) 기준으로 다시 낸다 (lib/deal-pct.ts)
const dealPct = (h: HotelOption, q: StayQuery) => dealPctFor(h.deal, stayTotal(h, nightsOf(q))?.value, shownPrice(h, q).value);
const DEAL_TIP = "검색할 때 함께 받은 이 숙소의 평소 요금과 지금 요금을 견준 비율이에요. 같은 날짜·인원 기준이고, 예약처 최종 총액과는 다를 수 있어요";

// 휴대폰: 결과 맨 위 높이 고정 'AI 추천 3곳' 가로 띠. AI 응답 전에는 같은 높이의 회색 자리만 (화면이 밀리지 않게)
function AiTop3({ hotels, reasons, pending, off, query, onOpen, taste }: { hotels: HotelOption[]; reasons: Map<string, string>; pending: boolean; off?: boolean; query: StayQuery; onOpen: (h: HotelOption) => void; taste?: React.ReactNode }) {
  usePriceVersion();
  const nights = nightsOf(query);
  const fit = partyFitText(query.adults, roomsOf(query)); // 이 인원으로 검색해 가격이 나온 곳이라 객실이 있다
  if (!pending && !hotels.length) return null;
  return (
    <section className="tb-top3" aria-label={off ? "확인한 낮은 가격 3곳" : "AI 추천 3곳"} aria-busy={pending}>
      <div className="tb-top3-head">
        <h2>{off ? "확인한 낮은 가격 3곳" : "AI 추천 3곳"}</h2>
        {!off && <AiSortInfo kind="stay" />}
        {taste}
      </div>
      <div className="tb-top3-row">
        {pending
          ? [0, 1, 2].map((i) => <div key={i} className="tb-top3-card skel" aria-hidden />)
          : hotels.map((h, i) => {
              const p = shownPrice(h, query);
              const why = reasons.get(h.token);
              return (
                <button key={h.token} type="button" className="tb-top3-card" onClick={() => onOpen(h)}>
                  <span className="tb-top3-ph" aria-hidden>
                    {h.image ? <img src={h.image} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : null}
                  </span>
                  <span className="tb-top3-rank">{i + 1}위</span>
                  <strong>{h.name}</strong>
                  <span className="tb-top3-price">
                    {p.none ? (
                      <small>예약처 가격 없음</small>
                    ) : p.value !== null ? (
                      <>
                        <PriceTag est={!p.verified} past={!!p.stale} />
                        <b>{won(p.value)}</b>
                        <small className="tb-top3-sub">{nights}박{p.stale && p.at ? ` · ${checkedText(p.at)}` : !p.verified ? " 예상 총액" : " 총액"}</small>
                      </>
                    ) : (
                      <small>예약 사이트에서 확인</small>
                    )}
                  </span>
                  {!off && fit && !p.none && p.value !== null && <span className="tb-top3-fit">✓ {fit}</span>}
                  {why && !isPlainReason(why) && <span className="tb-top3-why">{endDot(why)}</span>}
                </button>
              );
            })}
      </div>
    </section>
  );
}

export function StayRow({ h, query, reason, note, check, cheapest, saved, active, onSave, onOpen, onHover }: { h: HotelOption; query: StayQuery; reason?: string; note?: RankNote; check?: Checkpoints; cheapest?: boolean; saved: boolean; active?: boolean; onSave?: () => void; onOpen: () => void; onHover?: (token: string | null) => void }) {
  usePriceVersion();
  const nights = nightsOf(query);
  const t = shownPrice(h, query);
  const ref = useLazyPrice<HTMLElement>(h, query, true); // 화면에 잠깐 머문 카드부터 예약처 가격을 받아 금액을 맞춘다
  const watch = useWatch();
  // 담아 둔 숙소면 담을 때 금액과 '최신 확인 총액'을 견준다 (지켜보기 맨 위 요약과 같은 함수 · 같은 기준)
  const watchBusy = useWatchBusy();
  // 확인하는 중에는 오르내림을 먼저 보이지 않는다 (올랐어요 → 내려갔어요로 뒤집히던 문제)
  const pending = saved && (watchBusy || !!t.checking);
  const diff = saved && !pending ? savedDiff(h.token, query, savedBaseFor(h.token, query), watch) : null;
  return (
    <article ref={ref} className={`tb-srow${active ? " on" : ""}`} aria-current={active ? "true" : undefined} onMouseEnter={onHover ? () => onHover(h.token) : undefined} onMouseLeave={onHover ? () => onHover(null) : undefined}>
      <div className="tb-srow-img">
        <PhotoStrip images={h.images.length ? h.images : h.image ? [h.image] : []} name={h.name} onOpen={onOpen} />
        {onSave && (
          <button type="button" className={`tb-love${saved ? " on" : ""}`} aria-pressed={saved} aria-label={saved ? "찜 빼기" : "찜하기"} onClick={onSave}>
            <IconHeart size={18} on={saved} />
          </button>
        )}
      </div>
      <button type="button" className="tb-srow-body" onClick={onOpen}>
        {/* 배지는 사진 밖 제목 위 한 줄 (사진과 찜 버튼을 가리지 않게) */}
        {(reason || (cheapest && t.verified)) && (
          <span className="tb-srow-badges">
            {reason ? <em className="tb-badge ai">AI 추천</em> : null}
            {reason && !t.none && t.value !== null && partyFitText(query.adults, roomsOf(query)) ? <em className="tb-badge fit">✓ {partyFitText(query.adults, roomsOf(query))}</em> : null}
            {cheapest && t.verified ? <em className="tb-badge low">확인한 가격 중 최저</em> : null}
          </span>
        )}
        <strong className="tb-srow-name" title={h.name}>
          {h.name}
        </strong>
        {h.stars ? (
          <span className="tb-stars" aria-label={`${h.stars}성급`}>
            {"★".repeat(Math.min(5, Math.round(h.stars)))}
          </span>
        ) : null}
        <VibeTag gps={h.gps} />
        <span className="tb-srow-meta">{[h.kind, ...h.amenities.filter((a) => isShownAmenity(a) && !/와이파이/.test(a)).slice(0, 2)].filter(Boolean).join(" · ")}</span>
        {h.rating ? (
          <span className="tb-score">
            <b>{h.rating.toFixed(1)}</b>
            <strong>{ratingWord(h.rating)}</strong>
            {h.reviews ? <span>후기 {h.reviews.toLocaleString("ko-KR")}개</span> : null}
          </span>
        ) : null}
        {stayFactLine(h, t.fc) && <span className="tb-fact">{stayFactLine(h, t.fc)}</span>}
        {dealPct(h, query) !== null && <DealBadge pct={dealPct(h, query)!} tip={DEAL_TIP} />}
        {reason && !isPlainReason(reason) && (
          <span className="tb-why">
            <IconSpark size={15} /> {endDot(reason)}
          </span>
        )}
        {note && <RankLines note={note} />}
        <CheckLine c={check} fc={hasFreeCancel(h) || !!t.fc} />
        <PriceBlock p={t} nights={nights} />
        {pending ? <span className="tb-pchg wait">최신 가격 확인 중...</span> : diff !== null && <PriceChange diff={diff} />}
        <RowSellers h={h} query={query} />
      </button>
    </article>
  );
}

// 카드 위쪽 큰 사진. 휴대폰은 손가락으로 옆으로 넘기고, PC는 마우스를 올리면 나오는 화살표로 넘긴다
// 숙소 상세(big)는 사진 한 장씩, 화살표를 늘 보이고 '1/8'을 함께 보여 준다
// 사진이 없거나 모두 못 받으면 깨진 그림 대신 빈 자리에 '사진 없음'을 작게
export function NoPhoto({ onOpen }: { onOpen?: () => void }) {
  return (
    <div className="tb-nophoto" onClick={onOpen} aria-hidden>
      <small>사진 없음</small>
    </div>
  );
}

export function PhotoStrip({ images, name, onOpen, max = 5, big }: { images: string[]; name: string; onOpen?: () => void; max?: number; big?: boolean }) {
  const [bad, setBad] = useState<string[]>([]); // 받지 못한 사진은 빼고 넘긴다
  const list = images.slice(0, max).filter((src) => !bad.includes(src));
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const drop = (src: string) => setBad((b) => (b.includes(src) ? b : [...b, src]));
  const go = (d: number) => {
    const el = ref.current;
    if (el) el.scrollTo({ left: el.clientWidth * Math.max(0, Math.min(list.length - 1, at + d)), behavior: "smooth" });
  };
  if (!list.length) return <NoPhoto onOpen={onOpen} />;
  return (
    <>
      <div
        ref={ref}
        className={`tb-srow-photos${big ? " big" : ""}`}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        onClick={onOpen}
        aria-label={`${name} 사진 ${list.length}장`}
      >
        {list.map((src, i) => (
          <img
            key={src + i}
            src={src}
            alt={`${name} 사진 ${i + 1}`}
            loading="lazy"
            onError={() => drop(src)}
            // 화면이 열리기 전에 이미 실패한 사진도 뺀다
            ref={(el) => {
              if (el && el.complete && !el.naturalWidth && el.currentSrc) drop(src);
            }}
          />
        ))}
      </div>
      {list.length > 1 && (
        <>
          {big ? (
            <em className="tb-ph-count">
              {at + 1}/{list.length}
            </em>
          ) : (
            <span className="tb-dots" aria-hidden>
              {list.map((_, i) => (
                <i key={i} className={i === at ? "on" : undefined} />
              ))}
            </span>
          )}
          {at > 0 && (
            <button type="button" className="tb-ph-nav prev" aria-label="이전 사진" onClick={() => go(-1)}>
              <IconBack size={16} />
            </button>
          )}
          {at < list.length - 1 && (
            <button type="button" className="tb-ph-nav next" aria-label="다음 사진" onClick={() => go(1)}>
              <IconBack size={16} />
            </button>
          )}
        </>
      )}
    </>
  );
}

// AI 3곳 카드: 순위 이유 한 줄 + 확인하지 못한 조건 한 줄 (없으면 숨김)
export function RankLines({ note }: { note: RankNote }) {
  return (
    <>
      {note.why && <span className="tb-rank">{note.why}</span>}
      {note.unknown.length > 0 && <span className="tb-unk">확인하지 못한 조건: {note.unknown.join(", ")}</span>}
    </>
  );
}

// 담을 때보다 내려갔/올랐어요 한 줄
export function PriceChange({ diff }: { diff: number }) {
  return <span className={`tb-pchg${diff < 0 ? " down" : " up"}`}>{changeText(diff)}</span>;
}

// 카드 금액 영역 (P0-3).
// 확인 전: 회색·한 단계 얇은 금액 + '예상' 꼬리표, 아래 줄 'N박 · 예약처 확인 전 금액' (받는 중이면 '예약처 가격을 확인하는 중')
// 확인 후: 예약처 시트 1위 총액과 같은 금액 + '확인한 최저가 · 아고다' 칩

// 모바일: '예상' 금액과 예약처에서 확인한 금액이 다르면 차분한 주황 바탕으로 작게 알린다 (PC는 회색 '검색 때' 줄)
export function EstNote({ est, cost, at, noTime }: { est: number | null; cost: number; at: number; noTime?: boolean }) {
  if (est === null || Math.abs(est - cost) < 100) return null;
  return (
    <small className="tb-estnote">
      예상보다 {won(Math.abs(cost - est))} {cost > est ? "높아요" : "낮아요"}
      {noTime ? null : ` · ${checkedText(at || Date.now())}`}
    </small>
  );
}

// 카드 이동 버튼: 모든 카드가 같은 '가격 보기' + 작은 화살표 (2026-12-02 Part 2-1). 누르면 사이트 안 상세·비교 화면으로 간다.
// 예약처 이름은 밖으로 나가는 상세 화면 마지막 버튼에서만 쓴다
export function GoPrice() {
  return (
    <em className="tb-go">
      가격 보기 <IconArrow size={13} />
    </em>
  );
}

export function PriceBlock({ p, nights }: { p: ReturnType<typeof shownPrice>; nights: number }) {
  // 확인했더니 허용 예약처 가격이 0곳: 빈칸처럼 보이지 않게 회색 한 줄만 (찜은 사진 위 하트)
  if (p.none)
    return (
      <span className="tb-srow-price none">
        <small className="tb-none-note">확인한 예약처 가격이 없어요</small>
      </span>
    );
  const est = !p.verified;
  const perNight = nights > 1 && p.value !== null ? <small className="tb-per-night">(1박 약 {won(Math.round(p.value / nights / 100) * 100)})</small> : null;
  const foot = sellerCountText(p);
  if (est)
    return (
      <span className="tb-srow-price est">
        <span className="tb-price-line">
          {p.value !== null && <PriceTag est past={!!p.stale} />}
          <strong>{p.value !== null ? won(p.value) : "가격 확인"}</strong>
          {/* 'N박 · 예약처 확인 전 금액'은 목록 맨 위 안내 줄 한 번으로 옮겼다. 읽기 프로그램에는 그대로 알린다 */}
          {p.value !== null && <span className="tb-sr">{nights}박 예상가, 예약처 확인 전</span>}
        </span>
        {p.stale && p.at ? <small>{staleText(p.at)}</small> : null}
        {p.checking ? (
          <em className="tb-checking" role="status">
            <i aria-hidden /> 예약처 가격을 확인하는 중
          </em>
        ) : (
          <GoPrice />
        )}
        {foot && <small className="tb-sellers-n">{foot}</small>}
      </span>
    );
  return (
    <span className="tb-srow-price">
      {p.seller && <em className="tb-seller-chip">확인한 최저가 · {sellerDef(p.seller).ko}</em>}
      <span className="tb-price-line">
        {p.value !== null && <PriceTag />}
        <strong>{p.value !== null ? won(p.value) : "가격 확인"}</strong>
      </span>
      <small className="tb-price-sub">
        {nights}박 총액 {perNight}
      </small>
      {p.save ? <small className="tb-save-chip">두 번째로 싼 곳보다 <b>{won(p.save)}</b> 저렴해요</small> : null}
      {p.at ? <small className="tb-checked">{checkedText(p.at)}</small> : null}
      {p.was !== undefined && p.value !== null && <EstNote est={p.was} cost={p.value} at={p.at ?? 0} noTime />}
      <GoPrice />
      {foot && <small className="tb-sellers-n">{foot}</small>}
    </span>
  );
}

// PC 목록 행 안: 이미 확인한 예약처 총액 2곳 (새로 부르지 않는다. 화면에 머문 행의 가격 확인 결과만)
function RowSellers({ h, query }: { h: HotelOption; query: StayQuery }) {
  const v = getVerified(h.token, query);
  if (!v?.top || v.top.length < 2) return null;
  return (
    <span className="tb-rsel">
      {v.top.map((r, i) => (
        <span key={r.key + i} className={i === 0 ? "best" : undefined}>
          <small>{sellerDef(r.key).ko}{r.fc ? " · 무료 취소" : ""}</small>
          <b>{won(r.cost)}</b>
        </span>
      ))}
    </span>
  );
}
