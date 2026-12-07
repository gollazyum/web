import type { FlightOption, FlightResults } from "./flights";

// 항공 검색이 비었을 때 쓰는 조건들 (2026-12-07). 순수 함수만 (테스트용)
// departure_id·arrival_id 는 "ICN,GMP"처럼 공항을 쉼표로 이은 값이다

const list = (v: string | undefined) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

// 여러 공항(도시 전체) 검색이면 각 목록의 첫 공항(대표 공항)만으로 바꾼 조건. 이미 한 공항끼리면 null (다시 찾을 이유가 없다)
export function primaryParams(params: Record<string, string>): Record<string, string> | null {
  const from = list(params.departure_id);
  const to = list(params.arrival_id);
  if (from.length <= 1 && to.length <= 1) return null;
  return { ...params, departure_id: from[0] ?? "", arrival_id: to[0] ?? "" };
}

// 같은 노선·날짜·인원으로 손님이 따로 찾았을 만한 조건들 (저장분을 모으는 데만 쓴다. 유료 호출 없음).
// 도쿄 전체(NRT,HND)면 NRT 하나·HND 하나, 출발도 서울 전체·인천 하나·김포 하나… 원래 조건은 빼고 최대 12개
export function flightFallbackParams(params: Record<string, string>): Record<string, string>[] {
  const from = list(params.departure_id);
  const to = list(params.arrival_id);
  const froms = [...new Set([from.join(","), ...from])];
  const tos = [...new Set([to.join(","), ...to])];
  const out: Record<string, string>[] = [];
  for (const f of froms)
    for (const t of tos) {
      if (f === params.departure_id && t === params.arrival_id) continue;
      out.push({ ...params, departure_id: f, arrival_id: t });
    }
  return out.slice(0, 12);
}

const idOf = (o: FlightOption) => `${o.segments.map((s) => `${s.flightNo}@${s.departTime}`).join("|")}|${o.price}`;

// 개별 공항 저장분 여러 개 → 한 목록 (같은 편은 한 번만, 싼 순, 30편까지). 기준 시각은 가장 오래된 저장분 시각 (보수적으로)
export function mergeFlightResults(items: { data: FlightResults; at: number }[]): FlightResults | null {
  const seen = new Set<string>();
  const options = items
    .flatMap((x) => x.data.options ?? [])
    .filter((o) => {
      const k = idOf(o);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.price - b.price)
    .slice(0, 30);
  if (!options.length) return null;
  const ats = items.map((x) => x.data.checkedAt ?? x.at).filter((n) => Number.isFinite(n));
  return { options, lowest: options[0].price, level: null, typical: null, history: null, checkedAt: ats.length ? Math.min(...ats) : undefined };
}
