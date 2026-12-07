// 홈 관심 여행지 정기 갱신(배치) 계획: 어느 도시·조건을 먼저 받을지 정한다. 순수 함수만 (테스트용)
import { cityKey } from "./city-key";

// verify: 목록을 받은 뒤 추천 상위 숙소의 예약처 확인가(verified)까지 받는다 (홈 기본 검색 조건만)
export type BatchCond = { q: string; checkIn: string; checkOut: string; adults: number; why: "user" | "home" | "obs"; verify?: boolean };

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
// 한 번 실행할 때 쓰는 최대 유료 호출 수 (인기 도시 한 곳 목록 최대 4번 + 추천 상위 확인가 3번 = 7). BATCH_MAX_PAID_CALLS
export const VERIFY_TOP = 3;
export const batchMaxCalls = () => int(process.env.BATCH_MAX_PAID_CALLS, 7);
// 배치가 하루에 쓰는 최대 유료 호출 수 (손님 검색과 따로 센다). BATCH_DAILY_PAID_CAP, 0이면 배치를 끈다.
// 기본 60: 도시 3곳 × (홈 기본 조건 목록 4 + 확인가 3) = 21, 도시 3곳 × 관찰 날짜 3개 × 목록 4 = 36 → 57 (저장분이 살아 있으면 0번)
export const batchDailyCap = () => int(process.env.BATCH_DAILY_PAID_CAP, 60);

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

// 배치를 쉬는 한국 시간. 기본 01:00~04:00 만 쉬고 04:00 부터 새벽 갱신을 돌려 아침 첫 손님 전에 확인가를 채운다.
// (2026-12-07 이전: 22:00~07:00 을 쉬어 12/4~12/7 새벽 저장이 0행이었다.) BATCH_QUIET_HOURS="1-4" 처럼 바꾼다 ("off" 면 쉬지 않음)
export function quietWindow(env = process.env.BATCH_QUIET_HOURS): [number, number] | null {
  if ((env ?? "").trim().toLowerCase() === "off") return null;
  const m = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(env ?? "");
  const a = m ? Number(m[1]) : 1;
  const b = m ? Number(m[2]) : 4;
  return a >= 0 && a <= 23 && b >= 0 && b <= 24 && a !== b ? [a, b] : [1, 4];
}
export function inQuietHours(now = Date.now(), env = process.env.BATCH_QUIET_HOURS): boolean {
  const w = quietWindow(env);
  if (!w) return false;
  const h = new Date(now + 9 * 3_600_000).getUTCHours();
  const [a, b] = w;
  return a < b ? h >= a && h < b : h >= a || h < b;
}

export const CITY_LOCK_MS = 60 * 60_000; // 같은 도시는 1시간 안에 두 번 조회하지 않는다

export type RunLog = { city_key: string; check_in: string; run_day: string; run_at: string };

// 이번 실행에 받을 조건: 오늘 아직 안 받은 (도시, 관찰 날짜) 중, 최근 1시간 안에 받은 도시는 빼고, 한 도시는 한 번에 하나만.
// 순서: 가까운 날짜 먼저, 같은 날짜는 실행 번호(slot)로 도시를 돌아가며
// [2026-12-07] 맨 앞에 홈 검색 칸 기본 조건(3주 뒤 2박 성인 2)을 넣고 그 조건만 추천 상위 확인가까지 받는다 (아침 첫 손님이 가장 많이 보는 조건)
export function planBatch(cities: string[], names: Record<string, string>, slot: number, logs: RunLog[], now = Date.now()): BatchCond[] {
  const today = kstDay(now);
  const done = new Set(logs.filter((l) => l.run_day === today).map((l) => `${l.city_key}|${l.check_in}`));
  const locked = new Set(logs.filter((l) => now - Date.parse(l.run_at) < CITY_LOCK_MS).map((l) => l.city_key));
  const n = cities.length;
  const order = cities.map((_, i) => cities[(i + (n ? slot % n : 0)) % n]);
  const out: BatchCond[] = [];
  const used = new Set<string>();
  const home = homeDefaultCond(now);
  const dates = [home.checkIn, ...observationDates(now).filter((d) => d !== home.checkIn)];
  for (const checkIn of dates) {
    for (const k of order) {
      if (locked.has(k) || used.has(k) || done.has(`${k}|${checkIn}`)) continue;
      const isHome = checkIn === home.checkIn;
      out.push({ q: names[k] ?? k, checkIn, checkOut: plusDays(checkIn, OBS_NIGHTS), adults: 2, why: isHome ? "home" : "obs", ...(isHome ? { verify: true } : {}) });
      used.add(k);
    }
  }
  return out;
}
