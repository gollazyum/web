import type { FlightOption, FlightResults } from "@/lib/flights";
import { airlineKo } from "@/lib/flight-filters";
import { DATE, serpSearch, today, travelKey } from "@/lib/serpapi";
import { flightFallbackParams, mergeFlightResults, primaryParams } from "@/lib/flight-fallback";
import { flightCacheSec } from "@/lib/durable-cache";

// 실시간 항공권 가격. SerpApi의 Google Flights 결과를 받아 화면용으로 줄인다.
export const runtime = "nodejs";
// 외부 응답이 10초를 넘길 때가 있고, 빈 결과면 대표 공항으로 한 번 더 찾으므로 함수 시간을 넉넉히 준다
export const maxDuration = 60;

const MAX_OPTIONS = 30;
const AIRPORTS = /^[A-Z]{3}(,[A-Z]{3}){0,3}$/;
// 좌석 등급 → Google Flights travel_class (1 일반석, 2 프리미엄 일반석, 3 비즈니스, 4 일등석)
const CABIN: Record<string, string> = { y: "1", s: "2", c: "3", f: "4" };
const TOKEN = /^[A-Za-z0-9_\-=+/]{1,2000}$/;

function parseQuery(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const { from, to, depart, ret, adults, token, children, cabin, peek } = body as Record<string, unknown>;
  // P1-4: 소아 수, 좌석 등급
  if (children !== undefined && (typeof children !== "number" || !Number.isInteger(children) || children < 0 || children > 8)) return null;
  if (cabin !== undefined && (typeof cabin !== "string" || !CABIN[cabin])) return null;
  if (typeof from !== "string" || !AIRPORTS.test(from)) return null;
  if (typeof to !== "string" || !AIRPORTS.test(to)) return null;
  if (typeof depart !== "string" || !DATE.test(depart) || depart < today()) return null;
  if (typeof ret !== "string" || (ret && (!DATE.test(ret) || ret < depart))) return null;
  if (typeof adults !== "number" || !Number.isInteger(adults) || adults < 1 || adults > 9) return null;
  // 오는 편 조회: 가는 편 결과의 departure_token (왕복일 때만)
  if (token !== undefined && (typeof token !== "string" || !ret || !TOKEN.test(token))) return null;
  if (adults + ((children as number | undefined) ?? 0) > 9) return null;
  return { from, to, depart, ret, adults, children: (children as number | undefined) ?? 0, cabin: (cabin as string | undefined) ?? "y", token: (token as string | undefined) ?? "", peek: peek === true };
}

type Segment = {
  airline?: string;
  flight_number?: string;
  airplane?: string;
  duration?: number;
  departure_airport?: { id?: string; name?: string; time?: string };
  arrival_airport?: { id?: string; name?: string; time?: string };
};
type Trip = {
  flights?: Segment[];
  layovers?: { id?: string; duration?: number }[];
  total_duration?: number;
  price?: number;
  airline_logo?: string;
  departure_token?: string;
};
type SerpFlights = {
  best_flights?: Trip[];
  other_flights?: Trip[];
  price_insights?: { lowest_price?: number; price_level?: string; typical_price_range?: [number, number]; price_history?: [number, number][] };
};

function toOption(t: Trip): FlightOption | null {
  const segs = t.flights ?? [];
  const first = segs[0];
  const last = segs[segs.length - 1];
  if (!first || !last || typeof t.price !== "number") return null;
  return {
    price: t.price,
    airlines: [...new Set(segs.map((s) => s.airline).filter((a): a is string => !!a).map(airlineKo))],
    logo: t.airline_logo ?? "",
    departTime: first.departure_airport?.time ?? "",
    arriveTime: last.arrival_airport?.time ?? "",
    fromId: first.departure_airport?.id ?? "",
    toId: last.arrival_airport?.id ?? "",
    minutes: t.total_duration ?? 0,
    stops: (t.layovers ?? []).map((l) => l.id ?? "").filter(Boolean),
    segments: segs.map((s) => ({
      airline: airlineKo(s.airline ?? ""),
      flightNo: s.flight_number ?? "",
      plane: s.airplane ?? "",
      fromId: s.departure_airport?.id ?? "",
      fromName: s.departure_airport?.name ?? "",
      toId: s.arrival_airport?.id ?? "",
      toName: s.arrival_airport?.name ?? "",
      departTime: s.departure_airport?.time ?? "",
      arriveTime: s.arrival_airport?.time ?? "",
      minutes: s.duration ?? 0,
    })),
    layovers: (t.layovers ?? []).filter((l) => l.id).map((l) => l.duration ?? 0),
    ...(t.departure_token ? { token: t.departure_token } : {}),
  };
}

// 가격 흐름 (시각 초, 원) — 응답에 온 값만, 이상한 줄은 버린다. 최근 60개까지
function priceHistory(v: unknown): [number, number][] | null {
  if (!Array.isArray(v)) return null;
  const ok = v.filter((x): x is [number, number] => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[1] > 0).slice(-60);
  return ok.length >= 2 ? ok : null;
}

function shape(raw: Record<string, unknown>): FlightResults {
  const json = raw as SerpFlights;
  const options = [...(json.best_flights ?? []), ...(json.other_flights ?? [])]
    .map(toOption)
    .filter((o): o is FlightOption => !!o)
    .sort((a, b) => a.price - b.price)
    .slice(0, MAX_OPTIONS);
  const insights = json.price_insights;
  return {
    options,
    lowest: insights?.lowest_price ?? options[0]?.price ?? null,
    level: insights?.price_level ?? null,
    typical: insights?.typical_price_range ?? null,
    history: priceHistory(insights?.price_history),
    checkedAt: Date.now(), // 이 결과를 실제로 받은 시각 (저장분을 다시 써도 그대로 → 화면 '○분 전 확인')
  };
}

export async function POST(req: Request) {
  const q = parseQuery(await req.json().catch(() => null));
  if (!q) return Response.json({ error: "bad_request" }, { status: 400 });

  const params: Record<string, string> = {
    engine: "google_flights",
    departure_id: q.from,
    arrival_id: q.to,
    outbound_date: q.depart,
    type: q.ret ? "1" : "2",
    adults: String(q.adults),
    currency: "KRW",
    hl: "ko",
    gl: "kr",
  };
  if (q.ret) params.return_date = q.ret;
  if (q.children) params.children = String(q.children);
  if (q.cabin !== "y") params.travel_class = CABIN[q.cabin];
  // 왕복 첫 검색에는 가는 편만 온다. 카드의 '상세 보기'를 누르면 그 가는 편의 토큰으로 오는 편을 한 번 더 찾는다
  if (q.token) params.departure_token = q.token;
  // 같은 조건(출발·도착·편도/왕복·날짜·인원·좌석 등급)은 6시간 동안 저장된 결과를 쓴다 (Supabase flight_search_cache 한 곳 기준)
  // [2026-12-07] 0편 응답은 '항공편 없음'으로 저장하지 않는다:
  // 1) 여러 공항(도시 전체)이면 대표 공항(목록 첫 공항)끼리 한 번 더 찾는다
  // 2) 그래도 비면 같은 조건 저장분(48시간 안) → 같은 노선 개별 공항 저장분을 모아 기준 시각과 함께 보여 준다
  // 3) 그것도 없으면 424 temporarily_unavailable (화면: '일시적으로 항공편을 불러오지 못했어요')
  const ttlSec = flightCacheSec();
  return serpSearch(req, params, shape, undefined, {
    ttlSec,
    durable: { table: "flight_search_cache", maxAgeSec: ttlSec, kind: q.token ? "return" : "search" },
    isEmpty: (d) => !d.options.length,
    retryEmpty: q.token ? null : primaryParams(params),
    fallbackKeys: q.token ? [] : flightFallbackParams(params).map(travelKey),
    mergeFallback: mergeFlightResults,
    // peek: 화면이 새 검색과 같이 보내는 '저장된 결과 먼저 보기' (유료 호출 0번, 바로 응답)
    peek: q.peek,
  });
}
