// /chat 숙소 추천 상위 3곳을 코드로만 정한다 (2026-12-02 Part 1 C-8). AI는 순서를 정하지 않고, 정해진 3곳의 한 줄 이유만 쓴다.
// 같은 목록·같은 조건이면 몇 번을 불러도 같은 3곳·같은 순서가 나온다 (결정론적: 마지막 기준은 숙소 토큰 글자순).
// 서버(/api/trip-ai mode "rank")가 쓰고, 화면은 AI가 실패할 때 같은 함수로 같은 3곳을 보여 준다.
import { stayWants } from "./trip";
import { wantsStation } from "./stay-reason";

export const TOP_N = 3;

// 화면이 보내는 후보 한 곳 (숙소 목록에 실제로 보이는 값만)
export type RankItem = {
  token: string;
  name: string;
  total: number; // 숙박 총액 (예약처에서 확인한 값이 있으면 그 값, 없으면 목록 예상가). 모르면 0
  verified: boolean; // total 이 예약처에서 확인한 값인지
  none: boolean; // 예약처 가격을 확인했더니 허용 예약처 가격이 0곳 (추천 3곳에서 뺀다)
  stationMin: number | null; // 가까운 역까지 (분. 직선거리는 걸음 80m/분으로 바꾼 값). 모르면 null
  station: string; // "난바역까지 도보 5분" (화면 비교표와 같은 글)
  stars: number;
  rating: number;
  reviews: number;
  amenities: string; // 쉼표로 이은 편의시설
  seller: string; // 확인한 최저가 예약처 이름 (확인 전이면 "")
};

export type RankOpts = { budget: number; taste: string };
export type RankOut = { order: number[]; count: number; fit: number; over: boolean };

const BIG = Number.MAX_SAFE_INTEGER;

// 예산 묶음: 0 예산 안(확인·예상 총액 ≤ 예산) / 1 총액 모름 / 2 예산 넘음. 예산이 없으면 모두 0
export function budgetGroup(it: Pick<RankItem, "total">, budget: number): 0 | 1 | 2 {
  if (!budget) return 0;
  if (!(it.total > 0)) return 1;
  return it.total <= budget ? 0 : 2;
}

export function rankStays(items: RankItem[], o: RankOpts): RankOut {
  const wants = stayWants(o.taste);
  const station = wantsStation(o.taste);
  const hits = (it: RankItem) => wants.filter((w) => w.amenity.test(it.amenities)).length;
  const idx = items.map((_, i) => i).filter((i) => !items[i].none && items[i].token);
  idx.sort((a, b) => {
    const x = items[a];
    const y = items[b];
    return (
      budgetGroup(x, o.budget) - budgetGroup(y, o.budget) ||
      hits(y) - hits(x) ||
      (station ? (x.stationMin ?? BIG) - (y.stationMin ?? BIG) : 0) ||
      (x.total > 0 ? x.total : BIG) - (y.total > 0 ? y.total : BIG) ||
      (y.rating || 0) - (x.rating || 0) ||
      (y.reviews || 0) - (x.reviews || 0) ||
      (x.token < y.token ? -1 : x.token > y.token ? 1 : 0)
    );
  });
  const fit = o.budget ? items.filter((it) => !it.none && budgetGroup(it, o.budget) === 0).length : items.filter((it) => !it.none).length;
  return { order: idx.slice(0, TOP_N), count: items.length, fit, over: !!o.budget && fit === 0 };
}

// "도보 5분" → 5, "대중교통 8분" → 8, "직선 300m" → 4 (80m/분), "직선 1.2km" → 15. 못 읽으면 null
export function stationMinutes(text: string): number | null {
  const m = text.match(/(\d+)\s*분/);
  if (m) return Number(m[1]);
  const km = text.match(/([\d.]+)\s*km/);
  if (km) return Math.round((Number(km[1]) * 1000) / 80);
  const me = text.match(/(\d+)\s*m\b/);
  if (me) return Math.round(Number(me[1]) / 80);
  return null;
}

// AI에게 넘길 상위 3곳 한 줄씩 (필수 칸만: 이름, 총액(확인/예상), 역 거리, 성급, 평점, 최저가 예약처, 편의시설)
export function rankFacts(items: RankItem[]): string {
  return items
    .map((it, i) => {
      const total = it.total > 0 ? `${it.total.toLocaleString("ko-KR")}원(${it.verified ? "확인" : "예상"})` : "총액 모름";
      return `[${i + 1}] ${it.name} | 총액 ${total} | 역 ${it.station || "모름"} | ${it.stars ? `${it.stars}성급` : "성급 모름"} | 평점 ${it.rating || "모름"}${it.reviews ? `(${it.reviews})` : ""} | 최저가 예약처 ${it.seller || "확인 전"} | 편의시설 ${it.amenities.slice(0, 160) || "없음"}`;
    })
    .join("\n");
}
