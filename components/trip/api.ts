"use client";

import { koAirlines } from "@/lib/flight-filters";
import type { FlightResults } from "@/lib/flights";
import type { HotelPrices, HotelResults } from "@/lib/hotels";
import type { FlightQuery, ParseResult, PickResult, StayQuery } from "@/lib/trip";
import { airportsFor } from "@/lib/airports";
import { distText, nearby } from "@/lib/landmarks";
import { KID_AMENITY, stationText } from "@/lib/stay-reason";
import { hhmm } from "@/lib/trip";
import { priceCacheSec, stayCacheSec } from "@/lib/stay-cache";
import type { FlightOption } from "@/lib/flights";
import type { RankItem } from "@/lib/stay-rank";
import type { HotelOption } from "@/lib/hotels";

// 화면 → 서버 호출. 실패하면 status(연결 실패는 null)만 돌려준다 (서버 오류 원문은 화면에 쓰지 않는다)
export type Res<T> = { ok: true; data: T } | { ok: false; status: number | null };

// via: 도우미(/chat) 대화에서 부른 검색이면 "ai_chat" → 서버 유료 호출 기록의 caller_type (lib/paid-log.ts)
export type Via = "ai_chat";
// timeoutMs: 숙소·항공 검색은 서버가 20초에 끊으므로 화면도 25초가 지나면 기다리지 않고 실패로 본다 (2026-12-07 수정 3/4)
export const SEARCH_CLIENT_TIMEOUT_MS = 25_000;
async function post<T>(url: string, body: unknown, timeoutMs?: number, via?: Via): Promise<Res<T>> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(via ? { "x-triphint-caller": via } : {}) }, body: JSON.stringify(body), ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) });
    if (!r.ok) return { ok: false, status: r.status };
    return { ok: true, data: (await r.json()) as T };
  } catch {
    return { ok: false, status: null };
  }
}

// 같은 조건의 검색은 이 탭(sessionStorage)에 30분(숙소는 체크인 7일 이내 60분, 그 밖에는 2시간) 담아 두고 다시 부르지 않는다. 결과는 20~30곳이라 작다
const CACHE_MS = 30 * 60 * 1000;
const CACHE_PREFIX = "tb-cache-v1:";

type Cached<T> = { at: number; data: T };

function readCache<T>(key: string, ttlMs = CACHE_MS): Cached<T> | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const c = JSON.parse(raw) as Cached<T>;
    return Date.now() - c.at < ttlMs ? c : null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T) {
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // 저장소가 가득 차면 오래된 것부터 지우고 넘어간다
    try {
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith(CACHE_PREFIX))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // 저장소를 못 쓰면 캐시 없이 쓴다
    }
  }
}

// 성공한 응답만 담는다. at: 가격을 받아 온 시각 (예약처 시트의 '가격 확인 시각')
// 같은 조건을 동시에 부르면(미리 조회 + 시트 열기) 한 번만 보낸다
const pending = new Map<string, Promise<Res<unknown> & { at?: number }>>();

async function cached<T>(key: string, load: () => Promise<Res<T>>, fresh = false, ttlMs = CACHE_MS): Promise<Res<T> & { at?: number }> {
  const hit = fresh ? null : readCache<T>(key, ttlMs);
  if (hit) return { ok: true, data: hit.data, at: hit.at };
  const going = !fresh && pending.get(key);
  if (going) return going as Promise<Res<T> & { at?: number }>;
  const run = load().then((r) => {
    pending.delete(key);
    // 검색이 막혀 저장된 예상가로 만든 목록(saved)은 이 탭에 담지 않는다 (검색이 돌아오면 바로 새 목록을 받게)
    if (r.ok && !(r.data as { saved?: boolean } | null)?.saved) writeCache(key, r.data);
    return r.ok ? { ...r, at: Date.now() } : r;
  });
  pending.set(key, run);
  return run;
}

// stars: 성급 필터를 눌렀을 때만 "4" 또는 "4,5"처럼 그 성급만 다시 찾는다
export const searchStays = (q: StayQuery, stars?: string, via?: Via) => {
  const body = { q: q.place, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults, ...kids(q), ...(stars ? { stars } : {}) };
  return cached(`stay:${JSON.stringify(body)}`, () => post<HotelResults>("/api/hotels", body, SEARCH_CLIENT_TIMEOUT_MS, via), false, stayCacheSec(q.checkIn) * 1000);
};

// 숙소 목록 다음 쪽 (스크롤 끝에서만 부른다. 한 쪽 = 검색 1번). 같은 쪽은 이 탭에 잠시 담아 둔다
export const searchStaysPage = (q: StayQuery, page: string, stars?: string) => {
  const body = { q: q.place, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults, ...kids(q), page, ...(stars ? { stars } : {}) };
  return cached(`stay-page:${JSON.stringify(body)}`, () => post<HotelResults>("/api/hotels", body, SEARCH_CLIENT_TIMEOUT_MS), false, stayCacheSec(q.checkIn) * 1000);
};

// P1-4: 아동·소아·좌석 등급은 있을 때만 보낸다 (없으면 예전과 같은 요청 → 캐시도 그대로)
const kids = (q: { childAges?: number[] }) => (q.childAges?.length ? { childAges: q.childAges } : {});
const pax = (q: { children?: number; cabin?: string }) => ({ ...(q.children ? { children: q.children } : {}), ...(q.cabin && q.cabin !== "y" ? { cabin: q.cabin } : {}) });

// fresh: '다시 검색'·'가격 다시 보기'를 눌렀을 때만 이 탭과 서버의 저장된 가격을 건너뛴다
// detail: 전용 숙소 상세 페이지에서 부를 때 (서버가 새 조회만 하루 상한을 센다)
export const stayPrices = (token: string, q: StayQuery, name: string, fresh = false, detail = false) => {
  const body = { q: name.slice(0, 100), checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults, ...kids(q), token, ...(q.place ? { place: q.place.slice(0, 100) } : {}), ...(fresh ? { fresh: true } : {}), ...(detail ? { detail: true } : {}) };
  return cached(`price:${token}:${q.checkIn}:${q.checkOut}:${q.adults}:${(q.childAges ?? []).join(".")}`, () => post<HotelPrices>("/api/hotels/prices", body, SEARCH_CLIENT_TIMEOUT_MS), fresh, priceCacheSec(q.checkIn) * 1000);
};

export async function searchFlights(q: FlightQuery, via?: Via) {
  // 도시 코드(SEL, OSA)는 그 도시 공항들로 바꿔 보낸다
  const [from, to] = await Promise.all([airportsFor(q.from), airportsFor(q.to)]);
  const body = { from, to, depart: q.depart, ret: q.ret, adults: q.adults, ...pax(q) };
  return koFlights(await cached(`flight:${JSON.stringify(body)}`, () => post<FlightResults>("/api/flights", body, SEARCH_CLIENT_TIMEOUT_MS, via)));
}

// 같은 조건의 저장된 항공 결과만 바로 (유료 호출 0번). 새 검색이 늦을 때 화면에 먼저 그린다. 이 탭에 담아 두지 않는다
export async function peekFlights(q: FlightQuery) {
  const [from, to] = await Promise.all([airportsFor(q.from), airportsFor(q.to)]);
  const body = { from, to, depart: q.depart, ret: q.ret, adults: q.adults, ...pax(q), peek: true };
  return koFlights(await post<FlightResults>("/api/flights", body, 5_000));
}

// 손님이 누른 '다시 확인'(여러 곳 한 번에)의 결과 요약: 몇 곳 요청해 몇 곳 성공/실패했는지 (유료 호출 기록 paid_call_log 의 summary 줄)
export function refreshSummary(requested: number, ok: number, failed: number) {
  if (requested < 1) return;
  void post("/api/stats/refresh", { requested, ok, failed }).catch(() => {});
}

// 저장된 예전 응답·새로 생긴 표기까지 항공사 이름을 한국어로 맞춘다
function koFlights<R extends Res<FlightResults>>(r: R): R {
  return r.ok ? { ...r, data: { ...r.data, options: r.data.options.map(koAirlines) } } : r;
}

// 왕복: 가는 편 하나의 토큰으로 오는 편 후보를 한 번 찾는다 (카드 상세를 열 때만)
export async function searchFlightReturns(q: FlightQuery, token: string) {
  const [from, to] = await Promise.all([airportsFor(q.from), airportsFor(q.to)]);
  const body = { from, to, depart: q.depart, ret: q.ret, adults: q.adults, ...pax(q), token };
  return koFlights(await cached(`flightret:${token}`, () => post<FlightResults>("/api/flights", body, SEARCH_CLIENT_TIMEOUT_MS)));
}

export const parseText = (text: string, today: string, context: string) => post<ParseResult>("/api/trip-ai", { mode: "parse", text, today, context });

// P2: 같은 목록·같은 취향의 AI 추천은 이 탭에 담아 두고 다시 부르지 않는다 (홈 검색이 주소를 바꾸며 두 번 불리는 경우 포함)
function hashOf(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + text.length.toString(36);
}
const pickCached = (body: Record<string, unknown>) => {
  const key = `pick:${hashOf(JSON.stringify(body))}`;
  return cached(key, () => post<PickResult>("/api/trip-ai", body));
};

// AI가 실패하면(사용량 초과·설정 없음·잘못된 요청 제외) 한 번만 다시 부른다. 그래도 실패하면 화면이 확인한 가격 기준 3곳으로 바꾼다
// party: 인원 구성 (아동이 없으면 어린이 시설은 AI에게 보내지 않는다 → 이유·태그에 나오지 않는다)
type Party = { adults: number; kids: number };
export async function pickStays(list: HotelOption[], taste: string, budget: number, party: Party = { adults: 0, kids: 0 }) {
  const first = await pickStaysOnce(list, taste, budget, party);
  if (first.ok || first.status === 429 || first.status === 503 || first.status === 400) return first;
  return pickStaysOnce(list, taste, budget, party);
}

const pickStaysOnce = (list: HotelOption[], taste: string, budget: number, party: Party) =>
  pickCached({
    mode: "pick",
    kind: "stay",
    taste,
    budget,
    ...(party.adults ? { adults: party.adults, kids: party.kids } : {}),
    items: list.map((h) => ({
      name: h.name,
      kind: h.kind,
      stars: h.stars ?? 0,
      rating: h.rating ?? 0,
      reviews: h.reviews ?? 0,
      total: h.total ?? 0,
      perNight: h.perNight ?? 0,
      amenities: h.amenities.filter((a) => party.kids || !KID_AMENITY.test(a)).slice(0, 12).join(", "),
      deal: h.deal,
      // 패널에 보이는 거리 정보도 같이 넘긴다 (가까운 역·장소 소요 시간 + 주요 장소까지 직선거리). 고를 때만 쓰고 이유 문장에는 쓰지 않는다
      // station: 비교표 '역까지' 칸과 같은 값 (lib/stay-reason.ts)
      station: stationText(h),
      distance: [h.near ? `${h.near.name} ${h.near.how} ${h.near.mins}분` : "", ...nearby(h.gps).slice(0, 2).map((n) => `${n.name} 직선 ${distText(n.km)}`)].filter(Boolean).join(", "),
    })),
  });

// /chat 숙소 추천 (2026-12-02 C-8): 순서는 서버 코드가 정하고 AI는 3곳 이유만 (mode "rank"). 같은 후보·조건이면 이 탭에 담아 다시 부르지 않는다.
// 서버가 AI를 못 써도 같은 3곳(이유 빈 칸)을 돌려준다 → 화면이 사실로 이유를 채운다
export type RankResult = PickResult & { count: number; fit: number; over: boolean; ai: boolean };
export async function rankStaysAi(items: RankItem[], taste: string, budget: number, party: Party = { adults: 0, kids: 0 }) {
  const body = { mode: "rank", taste, budget, ...(party.adults ? { adults: party.adults, kids: party.kids } : {}), items };
  const key = `rank:${hashOf(JSON.stringify(body))}`;
  const first = await cached(key, () => post<RankResult>("/api/trip-ai", body));
  if (first.ok || first.status === 429 || first.status === 400) return first;
  return cached(key, () => post<RankResult>("/api/trip-ai", body));
}

// 항공 AI: 실패하면(사용량 초과·설정 없음 제외) 한 번만 다시 부른다
export async function pickFlights(list: FlightOption[], taste: string) {
  const first = await pickFlightsOnce(list, taste);
  if (first.ok || first.status === 429 || first.status === 503 || first.status === 400) return first;
  return pickFlightsOnce(list, taste);
}

const pickFlightsOnce = (list: FlightOption[], taste: string) =>
  pickCached({
    mode: "pick",
    kind: "flight",
    taste,
    items: list.map((o) => ({
      airlines: o.airlines.join(", "),
      depart: hhmm(o.departTime),
      arrive: hhmm(o.arriveTime),
      minutes: o.minutes,
      stops: o.stops.length,
      via: o.stops.join(", "),
      price: o.price,
    })),
  });

// 숙소 상세 'AI에게 물어보기': facts는 화면에 보이는 그 숙소 정보 (글)
export const askHotel = (facts: string, question: string) => post<{ answer: string }>("/api/trip-ai", { mode: "hotel", facts, question });

// 솔직 체크포인트 (AI 추천 3곳·숙소 상세에서만). 숙소 최대 3곳을 한 번에 보낸다
export const askChecks = (items: unknown[]) => post<{ items: { pros: string; checks: string[]; ai: boolean }[] }>("/api/trip-ai", { mode: "check", items });
