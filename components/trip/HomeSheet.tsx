"use client";

import { useEffect, useState } from "react";
import { COMPARED_VENDOR_NAMES } from "@/lib/hotel-sellers";
import { FLIGHT_OPTS, STAY_OPTS, stayTasteOf } from "@/lib/home-opts";
import type { FlightQuery, StayQuery } from "@/lib/trip";
import { SearchCard, type SearchKind, type StayCond } from "./SearchCard";
import { Sheet } from "./Sheet";
import { IconBed, IconPlane } from "./icons";

// 숙박 총액 상한 (원). 0 = 상관없음
const BUDGETS = [0, 200_000, 300_000, 500_000, 800_000, 1_200_000];
const budgetText = (b: number) => (b ? `${b / 10000}만 원 아래` : "상관없음");

type Props = {
  kind: SearchKind | null; // null이면 닫힘
  stay: Partial<StayQuery>;
  flight: Partial<FlightQuery>;
  onClose: () => void;
  onStay: (q: StayQuery, opts: string[]) => void;
  onFlight: (q: FlightQuery, opts: string[]) => void;
};

// 홈 '숙소 총액 비교'·'항공권 최저가' 타일을 누르면 올라오는 조건 입력 시트.
// 여행지·일정·인원(검색 카드 그대로) + 예산(숙소) + 빠른 조건 칩 + 한 줄 요청 → 검색 1번
export function HomeSheet({ kind, stay, flight, onClose, onStay, onFlight }: Props) {
  const [budget, setBudget] = useState(0);
  const [opts, setOpts] = useState<string[]>([]);
  const [wish, setWish] = useState("");
  // 열 때마다 지난번 칩·요청은 비우고, 예산은 넘어온 값으로
  useEffect(() => {
    if (!kind) return;
    setOpts([]);
    setWish("");
    setBudget(kind === "stay" ? (stay.budget ?? 0) : 0);
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = kind === "flight" ? FLIGHT_OPTS : STAY_OPTS;
  const flip = (id: string) => setOpts((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const taste = (base: string, extra: string) => [base, extra, wish.trim()].filter(Boolean).join(", ").slice(0, 200);

  return (
    <Sheet
      open={!!kind}
      onClose={onClose}
      label={kind === "flight" ? "항공권 최저가 조건 입력" : "숙소 총액 비교 조건 입력"}
      tall
      title={
        <>
          {kind === "flight" ? <IconPlane size={20} /> : <IconBed size={20} />}
          {kind === "flight" ? "항공권 최저가" : "숙소 총액 비교"}
        </>
      }
    >
      {kind && (
        <SearchCard
          fixed
          kind={kind}
          onKind={() => undefined}
          stay={stay}
          flight={flight}
          cta="예약처별 최저가 비교하기"
          onStay={(q) => onStay({ ...q, budget, taste: taste(q.taste, stayTasteOf(opts)) }, opts)}
          onFlight={(q) => onFlight({ ...q, taste: taste(q.taste, "") }, opts)}
        >
          {kind === "stay" && (
            <fieldset className="tb-hs-group">
              <legend>예산 (숙박 총액)</legend>
              <div className="tb-hs-chips">
                {BUDGETS.map((b) => (
                  <button key={b} type="button" className="tb-chip" aria-pressed={budget === b} onClick={() => setBudget(b)}>
                    {budgetText(b)}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset className="tb-hs-group">
            <legend>빠른 조건</legend>
            <div className="tb-hs-chips">
              {list.map((o) => (
                <button key={o.id} type="button" className="tb-chip" aria-pressed={opts.includes(o.id)} onClick={() => flip(o.id)}>
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="tb-hs-wish">
            <span>한 줄 요청 (선택)</span>
            <input value={wish} maxLength={100} onChange={(e) => setWish(e.target.value)} placeholder={kind === "flight" ? "예: 아이와 함께라 너무 이른 출발은 피하고 싶어요" : "예: 부모님 모시고 가니 조용하고 깨끗한 곳"} enterKeyHint="done" />
          </label>
        </SearchCard>
      )}
    </Sheet>
  );
}

const TRUST = ["검색·비교 무료", "결제는 공식 예약처에서", "추가 수수료 없음"]; // 61차: 휴대폰 한 줄에 들어가게 짧게
// 검색 바 바로 아래: 어느 예약처 총액을 함께 비교하는지 한 줄로 (lib/hotel-sellers.ts에서 숙소 가격을 받는 곳)
// 비교 예약처 이름은 lib/hotel-sellers.ts 한 곳에서 (홈 아래 '비교하는 예약처'와 같은 목록)
const COMPARED = COMPARED_VENDOR_NAMES;

// 홈 첫 화면 검색 칸. 2026-12-04: [숙소 | 항공권]을 검색창 밖 위쪽에 따로 두고, '한 줄로 말하기(도우미에게 묻기)' 탭은 뺐다.
// 도우미는 위 메뉴·아래 '지금 상황에 맞게'에서 연다
export function HomeSearch({ kind, onKind, stay, flight, onStay, onFlight, onStayCond }: { kind: SearchKind; onKind: (k: SearchKind) => void; stay: Partial<StayQuery>; flight: Partial<FlightQuery>; onStay: (q: StayQuery, opts: string[]) => void; onFlight: (q: FlightQuery, opts: string[]) => void; onStayCond?: (c: StayCond) => void }) {
  const budget = stay.budget ?? 0;
  return (
    <>
      <div className="tb-kind-tabs" role="tablist" aria-label="무엇을 찾을까요">
        {(
          [
            { id: "stay", label: "숙소", icon: <IconBed size={20} /> },
            { id: "flight", label: "항공권", icon: <IconPlane size={20} /> },
          ] as const
        ).map((k) => (
          <button key={k.id} type="button" role="tab" aria-selected={kind === k.id} className="tb-kind-tab" onClick={() => onKind(k.id)}>
            <span className="tb-kind-ic" aria-hidden>
              {k.icon}
            </span>
            {k.label}
          </button>
        ))}
      </div>
      <SearchCard
        kind={kind}
        onKind={onKind}
        stay={stay}
        flight={flight}
        cta="총액으로 찾기"
        tabsAbove
        onStayCond={onStayCond}
        onStay={(q) => onStay({ ...q, budget, taste: q.taste }, [])}
        onFlight={(q) => onFlight(q, [])}
      />
      <p className="tb-hs-sites">
        함께 비교하는 예약처 <b>{COMPARED.join(" · ")}</b>
      </p>
      <div className="tb-hs-under">
        <ul className="tb-hs-trust" aria-label="이용 안내">
          {TRUST.map((t) => (
            <li key={t}>
              <span aria-hidden>✓</span> {t}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
