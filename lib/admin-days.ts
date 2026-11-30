// 관리자 화면 날짜별 표 만들기 (서버·테스트 공통, 순수 함수)
import { kstDay } from "./visit";

export type StatRow = { day: string; metric: string; n: number };

export type DayRow = {
  day: string;
  visit: number | null;
  visitNew: number | null;
  stay: number | null;
  stayNew: number | null;
  price: number | null;
  priceNew: number | null;
  flight: number | null;
  flightNew: number | null;
  ai: number | null;
  aiChat: number | null;
  aiHelper: number | null;
  aiTrip: number | null;
  aiBooking: number | null;
  paid: number | null;
  registered: number | null;
  notices: number | null;
  refVisit: number | null;
  refJoin: number | null;
};

// 오늘까지 n일 (오래된 날부터), 한국 날짜
export function rangeDays(n: number, now = Date.now()): string[] {
  return Array.from({ length: n }, (_, i) => kstDay(now - (n - 1 - i) * 86_400_000));
}

export const kstMidnightIso = (day: string) => `${day}T00:00:00+09:00`;

// 저장된 시각(UTC) → 한국 날짜
export const kstOf = (iso: string) => kstDay(Date.parse(iso));

export function buildDays(
  days: string[],
  src: {
    stats: StatRow[] | null;
    usage: { usage_date: string; paid_check_count: number }[] | null;
    bookings: { created_at: string }[] | null;
    notices: { created_at: string }[] | null;
    refs: { day: string; kind: string; n: number }[] | null;
  },
): DayRow[] {
  const stat = (day: string, metric: string) => (src.stats ? src.stats.filter((r) => r.day === day && r.metric === metric).reduce((a, r) => a + r.n, 0) : null);
  const byDay = (rows: { created_at: string }[] | null, day: string) => (rows ? rows.filter((r) => kstOf(r.created_at) === day).length : null);
  const ref = (day: string, kind: string) => (src.refs ? src.refs.filter((r) => r.day === day && r.kind === kind).reduce((a, r) => a + r.n, 0) : null);
  return days.map((day) => {
    const aiChat = stat(day, "ai_chat");
    const aiHelper = stat(day, "ai_helper");
    const aiTrip = stat(day, "ai_trip");
    const aiBooking = stat(day, "ai_booking");
    return {
      day,
      visit: stat(day, "visit"),
      visitNew: stat(day, "visit_new"),
      stay: stat(day, "search_stay"),
      stayNew: stat(day, "search_stay_new"),
      price: stat(day, "search_price"),
      priceNew: stat(day, "search_price_new"),
      flight: stat(day, "search_flight"),
      flightNew: stat(day, "search_flight_new"),
      ai: src.stats ? (aiChat ?? 0) + (aiHelper ?? 0) + (aiTrip ?? 0) + (aiBooking ?? 0) : null,
      aiChat,
      aiHelper,
      aiTrip,
      aiBooking,
      paid: src.usage ? (src.usage.find((r) => r.usage_date === day)?.paid_check_count ?? 0) : null,
      registered: byDay(src.bookings, day),
      notices: byDay(src.notices, day),
      refVisit: ref(day, "visit"),
      refJoin: ref(day, "join"),
    };
  });
}

// 지켜보는 예약 수 단계: 500건 넘으면 가격 조회 요금제를 올릴 때
export const WATCH_PLAN_LIMIT = 500;
export const WATCH_WARN_AT = 400;
export function watchLevel(active: number | null): "ok" | "warn" | "over" | null {
  if (active === null) return null;
  if (active >= WATCH_PLAN_LIMIT) return "over";
  if (active >= WATCH_WARN_AT) return "warn";
  return "ok";
}
