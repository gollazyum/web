"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { today as localToday } from "@/lib/dates";
import { site } from "@/lib/site";
import { HOME_FAQ } from "@/lib/home-info";
import { readAiCount, readBigText, setBigText } from "@/lib/ui-prefs";
import { droppedOf, startRegister, useWatches } from "./BookingWatch";
import { useLocalBookings } from "./BookingRegister";

// 마이 탭 (시안 C 65회차): 지켜보는 예약 요약 · 예약 등록 · 알림 · 설정(취향·큰 글씨·AI 상담) · 도움말
export function MySettings({ tasteSummary, onTaste, onTrips }: { tasteSummary: string; onTaste: () => void; onTrips: () => void }) {
  const [big, setBig] = useState(false);
  const [aiCount, setAiCount] = useState(0);
  useEffect(() => {
    setBig(readBigText());
    setAiCount(readAiCount(localToday()));
  }, []);
  const [list] = useWatches();
  const locals = useLocalBookings();
  const watching = list === null ? (locals.length ? 0 : null) : list.filter((w) => w.status === "active").length;
  const down = list ? droppedOf(list).length : 0;
  const pickSize = (on: boolean) => {
    setBig(on);
    setBigText(on);
  };

  return (
    <div className="tb-set tb-myc">
      {/* 지켜보는 예약 요약 + 예약 등록 (시안 C 65회차) */}
      <section className="tb-myc-sum" id="my-sum" aria-label="지켜보는 예약">
        <div className="tb-myc-stats">
          <button type="button" onClick={onTrips}>
            <b>{watching === null ? "–" : `${watching}건`}</b>
            <small>지켜보는 예약</small>
          </button>
          <button type="button" onClick={onTrips}>
            <b className={down ? "down" : undefined}>{watching === null ? "–" : `${down}건`}</b>
            <small>가격이 내려간 예약</small>
          </button>
          <button type="button" onClick={onTrips}>
            <b>{locals.length}건</b>
            <small title="가격 확인 없이 이 기기에만 저장한 예약">저장만 한 예약</small>
          </button>
        </div>
        <button
          type="button"
          className="tb-myc-row"
          onClick={() => {
            startRegister();
            onTrips();
          }}
        >
          <span>
            <strong>예약 등록하기</strong>
            <small>예약 확인 캡처·메일 내용, 또는 직접 입력</small>
          </span>
          <Chev />
        </button>
      </section>

      <section className="tb-myc-group" id="my-alert">
        <h2>알림</h2>
        <button type="button" className="tb-myc-row" onClick={onTrips}>
          <span>
            <strong>예약한 호텔 가격이 내려가면</strong>
            <small>5,000원 이상 내려가면 지켜보기 맨 위에 아낄 수 있는 금액을 보여 드려요</small>
          </span>
          <Chev />
        </button>
        <button type="button" className="tb-myc-row" onClick={onTrips}>
          <span>
            <strong>찜한 숙소 가격 변화</strong>
            <small>지켜보기를 열면 하루 한 번 최근 찜한 숙소 5곳을 다시 확인해요</small>
          </span>
          <Chev />
        </button>
        <div className="tb-myc-row static">
          <span>
            <strong>휴대폰 알림</strong>
            <small>가격이 내려가면 휴대폰으로 알려 드리는 기능을 준비하고 있어요</small>
          </span>
          <em className="tb-myc-tag">준비 중</em>
        </div>
      </section>

      <section className="tb-myc-group" id="my-set">
        <h2>설정</h2>
        <button type="button" className="tb-myc-row" onClick={onTaste} id="my-taste">
          <span>
            <strong>내 취향 기준</strong>
            <small>{tasteSummary ? tasteSummary.split("\n").join(" · ") : "아직 없어요. 설정하면 AI가 보여 드리는 3곳이 취향에 맞춰져요"}</small>
          </span>
          <Chev />
        </button>
        <div className="tb-myc-row static" id="my-size">
          <span>
            <strong>큰 글씨 보기</strong>
            <small>켜면 글자와 버튼이 조금 더 커져요</small>
          </span>
          <button type="button" className="tb-switch" role="switch" aria-checked={big} aria-label="큰 글씨 보기" onClick={() => pickSize(!big)}>
            <span>
              <i />
            </span>
          </button>
        </div>
        <div className="tb-myc-row static" id="my-ai">
          <span>
            <strong>오늘 AI 상담</strong>
            <small>무료예요. 질문이 몰리면 잠시 쉬었다가 답해 드려요</small>
          </span>
          <em className="tb-myc-val">{aiCount}번</em>
        </div>
      </section>

      <section className="tb-myc-group" id="my-help">
        <h2>도움말</h2>
        <a className="tb-myc-row" href={`mailto:${site.contactEmail}`}>
          <span>
            <strong>문의하기</strong>
            <small>{site.contactEmail}</small>
          </span>
          <Chev />
        </a>
        <Link className="tb-myc-row" href="/terms">
          <span>
            <strong>이용약관</strong>
          </span>
          <Chev />
        </Link>
        <Link className="tb-myc-row" href="/privacy">
          <span>
            <strong>개인정보처리방침</strong>
          </span>
          <Chev />
        </Link>
        {/* 자주 묻는 질문: 2026-11-26 홈 아래에서 이곳으로 옮겼다 */}
        <div className="tb-faq">
          <h3 className="tb-h3">자주 묻는 질문</h3>
          {HOME_FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
        <p className="tb-set-sub">{site.footerNotice} 결제는 이동한 예약 사이트에서 이뤄지며, 이 앱은 결제를 대신 받지 않아요.</p>
      </section>
    </div>
  );
}

const Chev = () => (
  <svg className="tb-myc-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m9 18 6-6-6-6" />
  </svg>
);
