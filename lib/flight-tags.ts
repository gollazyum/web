// 항공 결과 꼬리표·요약 (2026-12-02 Part 2-14). 모두 이번 검색 응답 목록만으로 계산한다 (새 호출 없음).
import type { FlightOption } from "./flights";
import { durText } from "./flight-legs";
import { won } from "./trip";

// 출발 시간대: 00:00~05:59 '새벽 출발', 22:00~23:59 '심야 출발'. 시각을 모르면 빈 문자열
export function departTag(time: string | undefined): string {
  const m = /\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})/.exec(time ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  if (h >= 0 && h <= 5) return "새벽 출발";
  if (h >= 22 && h <= 23) return "심야 출발";
  return "";
}

// '가장 …' 꼬리표 기준: 전체 목록에서 단독 1등이고 2등과 gap 이상 차이 날 때만 (값이 낮을수록 1등)
export function strictLowest(values: number[], v: number, gap: number): boolean {
  const vals = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!vals.length || v !== vals[0]) return false;
  if (vals.length === 1) return true;
  return vals[1] !== vals[0] && vals[1] - vals[0] >= gap;
}

export const SHORT_GAP_MIN = 15; // '가장 짧은 비행': 2등보다 15분 이상 짧을 때만

// 정렬별 1위 (현재 받은 전체 목록 기준). 관련도순은 받은 순서 첫 편
export type FlightSort = "ai" | "price" | "early" | "short";
export function sortFirst(list: FlightOption[], sort: FlightSort): FlightOption | null {
  if (!list.length) return null;
  if (sort === "ai") return list[0];
  const by = {
    price: (a: FlightOption, b: FlightOption) => a.price - b.price,
    early: (a: FlightOption, b: FlightOption) => a.departTime.localeCompare(b.departTime),
    short: (a: FlightOption, b: FlightOption) => (a.minutes || Infinity) - (b.minutes || Infinity),
  }[sort];
  return [...list].sort(by)[0];
}

// 정렬 버튼 아랫줄: '324,000원 · 2시간 20분' (가는 편 소요 시간). 소요 시간을 모르면 null → 정렬 이름만
export function sortSummary(list: FlightOption[], sort: FlightSort): string | null {
  const o = sortFirst(list, sort);
  if (!o || !(o.minutes > 0) || !(o.price > 0)) return null;
  return `${won(o.price)} · ${durText(o.minutes)}`;
}

// 추천 2·3번이 1번보다 비싸지만 더 짧을 때: '1번보다 +N원 · N분 짧음'.
// 왕복이고 두 편의 오는 편 소요 시간을 다 알면 왕복 합산, 모르면 '가는 편 N분 짧음'. 조건이 아니면 null
export function vsFirst(first: FlightOption, o: FlightOption, round: boolean, backFirst?: number, back?: number): string | null {
  if (!(o.price > first.price)) return null;
  const both = round && !!backFirst && !!back;
  const a = first.minutes + (both ? backFirst! : 0);
  const b = o.minutes + (both ? back! : 0);
  if (!(first.minutes > 0 && o.minutes > 0) || !(b < a)) return null;
  const label = round && !both ? "가는 편 " : "";
  return `1번보다 +${won(o.price - first.price)} · ${label}${a - b}분 짧음`;
}
