import { addDays } from "./dates";
import { airportShort } from "./airports";

// 항공 빈 결과·조회 실패 때 손님이 바로 누를 다음 행동 (2026-12-07 수정 4/4). 순수 함수만 (테스트용)
export type NextQuery = { from: string; to: string; depart: string; ret: string; fromLabel?: string; toLabel?: string };
export type NextChip = { label: string; patch: Partial<NextQuery> };

// metros: 도시 코드 → 그 도시 공항 (예: TYO → [NRT, HND]). 도착(없으면 출발)이 도시 전체면 공항 하나씩 좁혀 찾는 칩
export function airportChips(q: NextQuery, metros: Record<string, string[]>, labelOf: (code: string) => string = (c) => c): NextChip[] {
  const side = metros[q.to]?.length ? "to" : metros[q.from]?.length ? "from" : null;
  if (!side) return [];
  return metros[q[side]].slice(0, 3).map((code) => ({
    label: `${airportShort(code)}(${code})만 보기`,
    patch: side === "to" ? { to: code, toLabel: labelOf(code) } : { from: code, fromLabel: labelOf(code) },
  }));
}

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

// 가는 날을 하루 앞·뒤로 (왕복이면 오는 날도 같이 옮겨 일정 길이를 지킨다). 오늘 이전 날짜는 빼고
export function nearDateChips(q: NextQuery, today: string): NextChip[] {
  return [-1, 1].flatMap((d) => {
    const depart = addDays(q.depart, d);
    if (depart < today) return [];
    const ret = q.ret ? addDays(q.ret, d) : "";
    return [{ label: `${d < 0 ? "하루 앞당겨" : "하루 늦춰"} ${md(depart)}${ret ? `~${md(ret)}` : ""}`, patch: { depart, ret } }];
  });
}

// 인기 노선: 같은 출발지·같은 날짜로 다른 인기 도시 (지금 도착지는 뺀다)
export function routeChips(q: NextQuery, routes: { to: string; toLabel: string; name: string }[], max = 2): NextChip[] {
  return routes
    .filter((r) => r.to !== q.to)
    .slice(0, max)
    .map((r) => ({ label: `${r.name} 같은 날짜로`, patch: { to: r.to, toLabel: r.toLabel } }));
}

// 카드 제목: 424(외부 응답이 비었고 저장된 결과도 없음)·연결 실패·오류는 '못 불러옴', 정상 응답 0편만 '항공편 없음'
export const FLIGHT_FAIL_TITLE = "지금 조건의 항공편을 한 번에 불러오지 못했어요";
export const FLIGHT_NONE_TITLE = "이 날짜·노선에는 지금 예약할 수 있는 항공편이 보이지 않아요";
