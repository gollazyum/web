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
// 배치가 하루에 쓰는 최대 유료 호출 수 (손님 검색과 따로 센다). BATCH_DAILY_PAID_CAP, 0이면 배치를 끈다.
// 기본 36: 도시 3곳 × 관찰 날짜 3개 × 인기 도시 한 번(최대 4번 호출)
export const batchDailyCap = () => int(process.env.BATCH_DAILY_PAID_CAP, 36);

// ---------- 2026-12-02 Part 1 B-7: 고정 관찰 날짜 묶음 ----------
// 예전: 실행마다 '3주 뒤 하루'만 받아 날짜가 매일 바뀌었다 → 같은 숙박일의 가격 흐름이 쌓이지 않았다.
// 지금: 다가오는 2~4주 안 금요일 체크인 2박(금~일) 3개(BATCH_OBS_DATES로 3~4개)를 정해, 도시×날짜마다 하루 1번만 기록한다.
// 같은 금요일은 약 3주 동안 매일 기록돼 같은 숙박일 위에 '평소보다' 비교 근거가 쌓인다
export const OBS_START_DAYS = 14;
export const OBS_NIGHTS = 2;
export function obsCount(env = process.env.BATCH_OBS_DATES): number {
  const n = Number(env);
  return Number.isInteger(n) && n >= 3 && n <= 4 ? n : 3;
}

const fridayFrom = (iso: string) => plusDays(iso, (5 - new Date(`${iso}T00:00:00Z`).getUTCDay() + 7) % 7);

// 관찰 체크인 날짜들 (금요일, 오늘+14일 이후 첫 금요일부터 1주 간격)
export function observationDates(now = Date.now(), count = obsCount()): string[] {
  const first = fridayFrom(plusDays(kstDay(now), OBS_START_DAYS));
  return Array.from({ length: count }, (_, i) => plusDays(first, i * 7));
}

// 한국 시간 22:00~07:00 에는 배치를 돌리지 않는다
export function inQuietHours(now = Date.now()): boolean {
  const h = new Date(now + 9 * 3_600_000).getUTCHours();
  return h >= 22 || h < 7;
}

export const CITY_LOCK_MS = 60 * 60_000; // 같은 도시는 1시간 안에 두 번 조회하지 않는다

export type RunLog = { city_key: string; check_in: string; run_day: string; run_at: string };

// 이번 실행에 받을 조건: 오늘 아직 안 받은 (도시, 관찰 날짜) 중, 최근 1시간 안에 받은 도시는 빼고, 한 도시는 한 번에 하나만.
// 순서: 가까운 날짜 먼저, 같은 날짜는 실행 번호(slot)로 도시를 돌아가며
export function planBatch(cities: string[], names: Record<string, string>, slot: number, logs: RunLog[], now = Date.now()): BatchCond[] {
  const today = kstDay(now);
  const done = new Set(logs.filter((l) => l.run_day === today).map((l) => `${l.city_key}|${l.check_in}`));
  const locked = new Set(logs.filter((l) => now - Date.parse(l.run_at) < CITY_LOCK_MS).map((l) => l.city_key));
  const n = cities.length;
  const order = cities.map((_, i) => cities[(i + (n ? slot % n : 0)) % n]);
  const out: BatchCond[] = [];
  const used = new Set<string>();
  for (const checkIn of observationDates(now)) {
    for (const k of order) {
      if (locked.has(k) || used.has(k) || done.has(`${k}|${checkIn}`)) continue;
      out.push({ q: names[k] ?? k, checkIn, checkOut: plusDays(checkIn, OBS_NIGHTS), adults: 2, why: "home" });
      used.add(k);
    }
  }
  return out;
}
