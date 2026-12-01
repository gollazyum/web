"use client";

// 홈 첫 화면 오른쪽 '여행 사진 카드 묶음' (2026-12-01 흰 바탕 90 : 블루 7 : 앰버 3 개편).
// - 사진은 저장소에 직접 올린 실제 사진(public/images/places)만 쓴다. 임시 그림·흐린 그림을 쓰지 않는다
// - 카드 위 금액·비교 문구는 TripApp이 넘겨 준 '저장된 가격 기록'만 쓴다 (유료 검색 0회). 기록이 없으면 금액 없이 안내만
// - 비교는 사이트가 실제로 계산하는 '지난주 같은 조건보다 N%'만 쓴다 (지난 1년·평소 가격 문구를 쓰지 않는다)
import Image from "next/image";
import { useState } from "react";
import { localPhotoUrl } from "@/lib/home-places";

export type DeckCard = {
  name: string;
  country: string;
  local: string;
  alt: string;
  line: string; // 카드 큰 글씨 한 줄 (예: '지난주 같은 조건보다 6% 낮아요' / '2박 총액 312,000원부터' / '이 도시 총액을 비교해 볼까요?')
  sub: string; // 작은 글씨 (확인 시각 · 최종 금액은 결제 화면에서 확인)
};

export function HeroDeck({ cards, onPick }: { cards: DeckCard[]; onPick: (name: string) => void }) {
  const [front, setFront] = useState(0);
  if (!cards.length) return null;
  const order = cards.map((_, i) => cards[(front + i) % cards.length]);
  return (
    <div className="tb-deck" aria-roledescription="여행지 카드" aria-label="여행지 힌트 카드">
      {order
        .map((c, i) => (
          <div key={c.name} className={`tb-deck-card d${i}`} aria-hidden={i > 0}>
            <Image
              loader={({ src, width }) => localPhotoUrl(src, width)}
              src={c.local}
              width={480}
              height={360}
              sizes="420px"
              alt={i === 0 ? c.alt : ""}
              priority={i === 0}
            />
            {i === 0 ? (
              <>
                <div className="tb-deck-top">
                  <span className="tb-deck-city">
                    {c.name} · {c.country}
                  </span>
                  <span className="tb-deck-count">
                    {front + 1} / {cards.length}
                  </span>
                </div>
                <div className="tb-deck-body">
                  <span className="tb-deck-hint">HINT</span>
                  <strong className="tb-deck-line">{c.line}</strong>
                  <small className="tb-deck-sub">{c.sub}</small>
                  <div className="tb-deck-act">
                    <button type="button" className="ghost" onClick={() => setFront((front + 1) % cards.length)}>
                      다음 도시
                    </button>
                    <button type="button" className="solid" onClick={() => onPick(c.name)}>
                      {c.name} 총액 보기
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <span className="tb-deck-name">{c.name}</span>
            )}
          </div>
        ))
        .reverse()}
    </div>
  );
}
