// 홈 관심 여행지 정기 갱신(배치) 계획: 어느 도시·조건을 먼저 받을지 정한다. 순수 함수만 (테스트용)
import { cityKey } from "./city-key";

export type BatchCond = { q: string; checkIn: string; checkOut: string; adults: number; why: "user" | "home" };

const DAY = 86_400_000;
const kstDay = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

// 홈 검색 칸 기본값과 같은 조건: 3주 뒤 체크인 · 2박 · 성인 2 (components/trip/InputSheets.tsx defaultDates, 한국 날짜)
export function homeDefaultCond(now = Date.now()): Pick<BatchCond, "checkIn" | "checkOut" | "adults"> {
  const t = kstDay(now);
  return { checkIn: plusDays(t, 21), checkOut: plusDays(t, 23), adults: 2 };
}

// 배치로 받는 도시 (영어 소문자 키). 환경변수 HOME_BATCH_CITIES="osaka,tokyo,fukuoka,sapporo" 처럼 바꾼다
export const DEFAULT_BATCH_CITIES = ["osaka", "tokyo", "fukuoka"];
export function batchCities(env = process.env.HOME_BATCH_CITIES): string[] {
  const list = (env ?? "").split(",").map((x) => cityKey(x)).filter(Boolean);
  return [...new Set(list.length ? list : DEFAULT_BATCH_CITIES)];
}

const int = (v: string | undefined, def: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : def;
};
// 한 번 실행할 때 쓰는 최대 유료 호출 수 (인기 도시 한 곳 목록 = 최대 4번). BATCH_MAX_PAID_CALLS
export const batchMaxCalls = () => int(process.env.BATCH_MAX_PAID_CALLS, 4);
// 배치가 하루에 쓰는 최대 유료 호출 수 (손님 검색과 따로 센다). BATCH_DAILY_PAID_CAP, 0이면 배치를 끈다
export const batchDailyCap = () => int(process.env.BATCH_DAILY_PAID_CAP, 24);

// 손님이 실제로 찾은 조건(목록 기록) 중 곧 저장 시간이 끝나거나 방금 끝난 것. 체크인이 7일 안이면 저장 시간이 1시간이라 넣지 않는다
export type SeenRow = { place: string | null; stay_date: string; nights: number; adults: number; updated_at: string };
const EXPIRE_MS = 12 * 3_600_000;
export function userConds(rows: SeenRow[], cities: string[], now = Date.now()): BatchCond[] {
  const far = plusDays(kstDay(now), 7);
  const seen = new Map<string, { c: BatchCond; at: number }>();
  for (const r of rows) {
    const at = Date.parse(r.updated_at);
    if (!r.place || !Number.isFinite(at) || r.stay_date <= far || !cities.includes(cityKey(r.place))) continue;
    const age = now - at;
    if (age < EXPIRE_MS - 60 * 60_000 || age > EXPIRE_MS + 60 * 60_000) continue; // 끝나기 1시간 전 ~ 끝난 뒤 1시간
    const c: BatchCond = { q: r.place.trim(), checkIn: r.stay_date, checkOut: plusDays(r.stay_date, r.nights), adults: r.adults, why: "user" };
    const k = `${cityKey(c.q)}|${c.q}|${c.checkIn}|${c.checkOut}|${c.adults}`;
    const old = seen.get(k);
    if (!old || at > old.at) seen.set(k, { c, at });
  }
  return [...seen.values()].sort((a, b) => a.at - b.at).map((x) => x.c);
}

// 순서: 손님이 찾았던 조건(곧 끝남) → 홈 기본 조건의 도시들을 실행마다 돌아가며 (slot: 실행 번호)
export function planBatch(user: BatchCond[], cities: string[], names: Record<string, string>, slot: number, now = Date.now()): BatchCond[] {
  const d = homeDefaultCond(now);
  const n = cities.length;
  const home = cities.map((_, i) => cities[(i + (n ? slot % n : 0)) % n]).map((k): BatchCond => ({ q: names[k] ?? k, ...d, why: "home" }));
  // 같은 검색어·날짜·인원은 한 번만 (검색 저장 키가 같다)
  const key = (c: BatchCond) => `${c.q.toLowerCase()}|${c.checkIn}|${c.checkOut}|${c.adults}`;
  const out = new Map<string, BatchCond>();
  for (const c of [...user, ...home]) if (!out.has(key(c))) out.set(key(c), c);
  return [...out.values()];
}
