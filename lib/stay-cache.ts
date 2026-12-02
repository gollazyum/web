// 숙소 검색·가격을 다시 쓰는 시간 (2026-11-30 초록 지시: 같은 조건이면 유료 조회를 다시 하지 않는다).
// - 목록: 같은 도시·체크인·박 수·인원이면 6시간 동안 저장된 결과를 쓴다 (체크인이 가까워도 같다)
// - 해외 인기 도시 60곳 목록: 체크인 7일 밖이면 12시간 (app/api/hotels POPULAR_CACHE_SEC), 7일 안이면 6시간
// - 숙소 한 곳의 예약처별 가격(확인가): 같은 숙소·체크인·박 수·인원이면 12시간
// 서버 캐시(app/api/hotels)와 이 탭의 캐시(components/trip/api.ts)가 같이 쓴다
export const STAY_CACHE_NEAR_SEC = 6 * 60 * 60;
export const STAY_CACHE_SEC = 6 * 60 * 60;
const NEAR_DAYS = 7;

// 체크인이 7일 안인지 (한국 날짜 기준). checkIn: YYYY-MM-DD
export function isNearCheckIn(checkIn: string, now = Date.now()): boolean {
  const today = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  const days = (Date.parse(`${checkIn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return !(Number.isFinite(days) && days > NEAR_DAYS);
}

// 목록 저장 시간: 6시간
export function stayCacheSec(checkIn: string, now = Date.now()): number {
  return isNearCheckIn(checkIn, now) ? STAY_CACHE_NEAR_SEC : STAY_CACHE_SEC;
}

// 숙소 한 곳의 예약처별 가격: 12시간. 지난 가격도 화면에서 지우지 않고 '변동 가능'으로 보여 준다 (components/trip/prices.ts)
export const PRICE_CACHE_SEC = 12 * 60 * 60;
export function priceCacheSec(_checkIn?: string, _now?: number): number {
  return PRICE_CACHE_SEC;
}
