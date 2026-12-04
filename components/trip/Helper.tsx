"use client";

import { useState } from "react";
import { HELPER_TOPICS, PRODUCTS, SITUATIONS, topicsOf, type HelperTopic, type Product, type Situation, type TopicIcon } from "@/lib/helper-topics";
import { won } from "@/lib/trip";
import { useWatches } from "./BookingWatch";
import { IconArrow, IconBag, IconBed, IconCalendar, IconChat, IconCheck, IconPin, IconPlane, IconPlus, IconWifi } from "./icons";

// 2026-12-04 예약 비서 개편: 둘러보기 · 홈 '지금 상황에 맞게' · 도우미 첫 카드가 같은 부품을 쓴다.
// 도우미는 비교·정리·알림·안내까지만 한다. 예약·결제·취소는 공식 예약처에서 직접 (화면마다 한 줄로 밝힌다)

export const SCOPE_NOTE = "TripHint는 비교하고 알려 드려요. 예약·결제는 공식 예약처에서 직접 하시면 돼요.";

// ---------- 아이콘 ----------
const Stroke = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
export function TopicGlyph({ icon, size = 20 }: { icon: TopicIcon; size?: number }) {
  switch (icon) {
    case "pin":
      return <IconPin size={size} />;
    case "plane":
      return <IconPlane size={size} />;
    case "bag":
      return <IconBag size={size} />;
    case "wifi":
      return <IconWifi size={size} />;
    case "check":
      return <IconCheck size={size} />;
    case "compare":
      return <Stroke size={size} d="M4 5h6v14H4zM14 5h6v14h-6z" />;
    case "chart":
      return <Stroke size={size} d="M4 19h16M5 15l4-4 3 3 6-7" />;
    case "shield":
      return <Stroke size={size} d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6zM9 12l2 2 4-4" />;
    case "bell":
      return <Stroke size={size} d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" />;
    case "doc":
      return <Stroke size={size} d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" />;
    case "mail":
      return <Stroke size={size} d="M4 6h16v12H4zM4 7l8 6 8-6" />;
    case "ticket":
      return <Stroke size={size} d="M4 8a2 2 0 0 0 0 4v4h16v-4a2 2 0 0 1 0-4V4H4zM14 4v16" />;
    case "alert":
      return <Stroke size={size} d="M12 4 2.5 20h19zM12 10v4M12 17h.01" />;
  }
}

// ---------- 내 예약 · 마감 ----------
// 등록한 예약(가격 지킴이)에서 무료 취소 마감이 가까운 순으로 2건까지. 금액·날짜는 등록 목록에 있는 값만 쓴다 (유료 검색 0회)
const DAY = 86_400_000;
const kstToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const mdKo = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
const dLeft = (iso: string | null): number | null => {
  if (!iso) return null;
  const n = Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${kstToday()}T00:00:00Z`)) / DAY);
  return n >= 0 ? n : null;
};

export function BookingStrip({ onTrips, compact }: { onTrips: () => void; compact?: boolean }) {
  const [watches] = useWatches();
  if (watches === null) return null; // 불러오는 동안은 자리를 비워 둔다 (등록 없는 사람에게 깜빡이지 않게)
  const active = watches
    .filter((w) => w.status === "active" && w.checkIn >= kstToday())
    .map((w) => ({ w, d: dLeft(w.freeCancelUntil) }))
    .sort((a, b) => (a.d ?? 9999) - (b.d ?? 9999) || a.w.checkIn.localeCompare(b.w.checkIn));
  const shown = active.slice(0, compact ? 1 : 2);
  return (
    <section className={`tb-bstrip${compact ? " compact" : ""}`} aria-label="내 예약 · 마감">
      {shown.map(({ w, d }, i) => (
        <button key={w.id} type="button" className={`tb-bstrip-card${i === 0 ? " lead" : ""}`} onClick={onTrips}>
          <span className="tb-bstrip-ic" aria-hidden>
            <IconBed size={20} />
          </span>
          <span className="tb-bstrip-text">
            <strong>
              {[w.place, w.name].filter(Boolean).join(" ")} · {md(w.checkIn)}–{md(w.checkOut)}
            </strong>
            <small>
              {w.freeCancelUntil ? `무료 취소 마감 ${mdKo(w.freeCancelUntil)}` : "무료 취소 마감 날짜 없음"} · {w.latest !== null && w.latest < w.bookedPrice ? `지금 ${won(w.latest)} (예약가보다 ${won(w.bookedPrice - w.latest)} ↓)` : "가격 지켜보는 중"}
            </small>
          </span>
          {d !== null && w.freeCancelUntil && <em className="tb-bstrip-d">{d === 0 ? "무료 취소 오늘까지" : `무료 취소 D-${d}`}</em>}
        </button>
      ))}
      {shown.length === 0 ? (
        <button type="button" className="tb-bstrip-card empty" onClick={onTrips}>
          <span className="tb-bstrip-ic" aria-hidden>
            <IconCalendar size={20} />
          </span>
          <span className="tb-bstrip-text">
            <strong>예약한 숙소가 있나요?</strong>
            <small>등록하면 무료 취소 마감과 가격을 체크인 전까지 대신 챙겨요</small>
          </span>
          <em className="tb-bstrip-go">
            <IconPlus size={16} /> 내 예약 추가
          </em>
        </button>
      ) : (
        <button type="button" className="tb-bstrip-add" onClick={onTrips}>
          <IconPlus size={16} /> 예약 추가
        </button>
      )}
    </section>
  );
}

// ---------- 상황 3탭 + 상품 칩 ----------
export function SituationPicker({ sit, prod, onSit, onProd }: { sit: Situation; prod: Product | null; onSit: (s: Situation) => void; onProd: (p: Product | null) => void }) {
  return (
    <div className="tb-sitpick">
      <div className="tb-sit-tabs" role="tablist" aria-label="지금 상황">
        {SITUATIONS.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={sit === s.id} onClick={() => onSit(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="tb-prod-chips" role="group" aria-label="예약 종류">
        {PRODUCTS.map((p) => (
          <button key={p.id} type="button" aria-pressed={prod === p.id} onClick={() => onProd(prod === p.id ? null : p.id)}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- 홈: 지금 상황에 맞게 (카드 4장 미리보기) ----------
export function HomeSituations({ onPick, onBrowse }: { onPick: (t: HelperTopic) => void; onBrowse: () => void }) {
  const [sit, setSit] = useState<Situation>("before");
  const [prod, setProd] = useState<Product | null>("stay");
  const list = topicsOf(sit, prod);
  const shown = (list.length ? list : topicsOf(sit)).slice(0, 4);
  return (
    <section className="tb-sec tb-sit" aria-labelledby="tb-sit-h">
      <div className="tb-sit-head">
        <div>
          <h2 id="tb-sit-h">지금 상황에 맞게</h2>
          <p>누르면 도우미가 그 일을 이어서 해요.</p>
        </div>
        <button type="button" className="tb-link" onClick={onBrowse}>
          둘러보기 전체 <IconArrow size={16} />
        </button>
      </div>
      <SituationPicker sit={sit} prod={prod} onSit={setSit} onProd={setProd} />
      <div className="tb-sit-cards">
        {shown.map((t) => (
          <button key={t.id} type="button" className="tb-sit-card" onClick={() => onPick(t)}>
            <span className="tb-sit-ic" aria-hidden>
              <TopicGlyph icon={t.icon} />
            </span>
            <strong>{t.title}</strong>
            <small>{t.desc}</small>
            <em>
              <IconChat size={16} /> 도우미로
            </em>
          </button>
        ))}
      </div>
      <p className="tb-scope">
        <IconCheck size={16} /> {SCOPE_NOTE}
      </p>
    </section>
  );
}

// ---------- 둘러보기 ----------
export function BrowseView({ active, onPick, onTrips }: { active: string | null; onPick: (t: HelperTopic) => void; onTrips: () => void }) {
  const [sit, setSit] = useState<Situation>("before");
  const [prod, setProd] = useState<Product | null>(null);
  const list = topicsOf(sit, prod);
  return (
    <main className="tb-browse">
      <header className="tb-browse-head">
        <h1>둘러보기</h1>
        <p>예약 전부터 문제가 생겼을 때까지, 지금 상황을 고르세요.</p>
      </header>
      <BookingStrip onTrips={onTrips} compact />
      <SituationPicker sit={sit} prod={prod} onSit={setSit} onProd={setProd} />
      {list.length ? (
        <ul className="tb-hlist">
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" className="tb-topic" aria-current={active === t.id ? "true" : undefined} onClick={() => onPick(t)}>
                <span className="tb-topic-ic" aria-hidden>
                  <TopicGlyph icon={t.icon} />
                </span>
                <span className="tb-topic-text">
                  <strong>{t.title}</strong>
                  <small>{t.desc}</small>
                </span>
                {active === t.id ? (
                  <em className="tb-topic-on">진행 중</em>
                ) : (
                  <span className="tb-topic-go" aria-hidden>
                    <IconChat size={18} />
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-hlist-none">이 상황의 {PRODUCTS.find((p) => p.id === prod)?.label} 도움말은 준비 중이에요.</p>
      )}
      <p className="tb-scope">
        <IconCheck size={16} /> {SCOPE_NOTE}
      </p>
    </main>
  );
}

// ---------- 도우미 첫 카드: 고른 할 일 ----------
export function TopicIntro({ topic, busy, onSay, onAction, onClose }: { topic: HelperTopic; busy: boolean; onSay: (text: string) => void; onAction?: () => void; onClose: () => void }) {
  const sit = SITUATIONS.find((s) => s.id === topic.sit)?.label;
  const prod = PRODUCTS.find((p) => p.id === topic.prod)?.label;
  return (
    <div className="tb-topic-intro">
      <div className="tb-topic-intro-head">
        <span className="tb-hint-badge">HINT</span>
        <span>
          <small>
            지금 하는 일 · {sit} · {prod}
          </small>
          <strong>{topic.title}</strong>
        </span>
        <button type="button" className="tb-topic-intro-x" onClick={onClose}>
          다른 일 하기
        </button>
      </div>
      <p>{topic.desc}. 아래 문장을 누르거나 직접 적어 주세요.</p>
      <div className="tb-examples">
        {topic.examples.map((e) => (
          <button key={e} type="button" disabled={busy} onClick={() => onSay(e)}>
            {e}
          </button>
        ))}
        {topic.action && onAction && (
          <button type="button" className="act" onClick={onAction}>
            {topic.action.label}
          </button>
        )}
      </div>
    </div>
  );
}

// 도우미가 비어 있을 때: 상황별 빠른 시작 (둘러보기와 같은 목록)
export function HelperQuickStart({ onPick }: { onPick: (t: HelperTopic) => void }) {
  const picks = ["compare", "timing", "price-drop", "no-booking"].map((id) => HELPER_TOPICS.find((t) => t.id === id)!).filter(Boolean);
  return (
    <div className="tb-quick" role="group" aria-label="바로 시작">
      {picks.map((t) => (
        <button key={t.id} type="button" onClick={() => onPick(t)}>
          <TopicGlyph icon={t.icon} size={18} /> {t.title}
        </button>
      ))}
    </div>
  );
}
