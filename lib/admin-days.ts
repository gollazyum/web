// 관리자 화면 날짜별 표 만들기 (서버·테스트 공통, 순수 함수)
import { cityLabel } from "./city-key";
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
  outStay: number | null;
  outFlight: number | null;
  searchFail: number | null;
  searchQuota: number | null;
  aiFail: number | null;
  cronRun: number | null;
  cronError: number | null;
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
      outStay: stat(day, "out_stay"),
      outFlight: stat(day, "out_flight"),
      searchFail: stat(day, "search_fail"),
      searchQuota: stat(day, "search_quota"),
      aiFail: stat(day, "ai_fail"),
      cronRun: stat(day, "cron_run"),
      cronError: stat(day, "cron_error"),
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

// ---------- 인기 도시 ----------

export function topCities(stats: StatRow[] | null, days: string[], n = 5): { key: string; label: string; count: number }[] {
  if (!stats) return [];
  const inRange = new Set(days);
  const sum = new Map<string, number>();
  for (const r of stats) {
    if (!inRange.has(r.day) || !r.metric.startsWith("city_")) continue;
    const k = r.metric.slice(5);
    sum.set(k, (sum.get(k) ?? 0) + r.n);
  }
  return [...sum.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([key, count]) => ({ key, label: cityLabel(key) || key, count }));
}

// ---------- 이번 달 비용 ----------

// AI(Haiku 5.5) 요금: 100만 토큰당 입력 $0.10, 출력 $0.50 (2026-11 기준). 원화는 대략 1달러 1,400원으로 본다
export const AI_USD_PER_M_IN = 0.1;
export const AI_USD_PER_M_OUT = 0.5;
export const KRW_PER_USD = 1400;

export type MonthCost = {
  month: string; // YYYY-MM
  paid: number | null; // 이번 달 유료 가격 조회
  paidProjected: number | null; // 이 속도면 이달 말
  aiKrw: number | null; // AI 대략 비용 (원)
  aiKrwProjected: number | null;
};

export function monthCost(
  today: string,
  stats: StatRow[] | null,
  usage: { usage_date: string; paid_check_count: number }[] | null,
): MonthCost {
  const month = today.slice(0, 7);
  const dayNo = Number(today.slice(8, 10));
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const project = (v: number | null) => (v === null ? null : Math.round((v / Math.max(1, dayNo)) * daysInMonth));
  const paid = usage ? usage.filter((r) => r.usage_date.startsWith(month)).reduce((a, r) => a + r.paid_check_count, 0) : null;
  let aiKrw: number | null = null;
  if (stats) {
    const tok = (metric: string) => stats.filter((r) => r.day.startsWith(month) && r.metric === metric).reduce((a, r) => a + r.n, 0);
    // 캐시에서 읽은 입력(ai_tokens_cached_in)은 입력 단가의 1/10 (2026-12-02 프롬프트 캐싱)
    const usd = (tok("ai_tokens_in") / 1e6) * AI_USD_PER_M_IN + (tok("ai_tokens_cached_in") / 1e6) * AI_USD_PER_M_IN * 0.1 + (tok("ai_tokens_out") / 1e6) * AI_USD_PER_M_OUT;
    aiKrw = Math.round(usd * KRW_PER_USD);
  }
  return { month, paid, paidProjected: project(paid), aiKrw, aiKrwProjected: project(aiKrw) };
}

// ---------- 상태 신호등 ----------

export type Light = { key: string; label: string; level: "ok" | "warn" | "bad" | "off"; text: string };

export function healthLights(input: {
  today: DayRow;
  minutesToday: number; // 한국 자정부터 지난 분
  paidCap: number;
  left: { left: number; total: number; ratio: number } | null;
  emailFailedToday: number | null;
  projectedPaid: number | null;
}): Light[] {
  const t = input.today;
  const lights: Light[] = [];

  // 자동 가격 확인: 15분마다 1번이 정상
  if (t.cronRun === null) lights.push({ key: "cron", label: "가격 지킴이 자동 확인", level: "off", text: "아직 세지 않아요" });
  else {
    const expected = Math.floor(input.minutesToday / 15);
    const low = expected >= 3 && t.cronRun < expected * 0.6;
    const err = (t.cronError ?? 0) > 0;
    lights.push({
      key: "cron",
      label: "가격 지킴이 자동 확인",
      level: low ? "bad" : err ? "warn" : "ok",
      text: low ? `오늘 ${t.cronRun}번만 돌았어요 (정상이면 약 ${expected}번). 자동 확인이 멈췄을 수 있어요` : err ? `오늘 ${t.cronRun}번 중 ${t.cronError}번 중간에 멈췄어요` : `오늘 ${t.cronRun}번 돌았어요`,
    });
  }

  // 가격 조회
  const paidToday = t.paid ?? 0;
  if (t.searchQuota === null) lights.push({ key: "search", label: "가격 조회", level: "off", text: "아직 세지 않아요" });
  else if ((t.searchQuota ?? 0) > 0) lights.push({ key: "search", label: "가격 조회", level: "bad", text: `조회 한도를 넘어서 ${t.searchQuota}번 실패했어요. 요금제를 확인해 주세요` });
  else if (input.left && input.left.ratio < 0.2) lights.push({ key: "search", label: "가격 조회", level: "warn", text: `이번 달 남은 조회가 ${Math.round(input.left.ratio * 100)}%예요` });
  else if (paidToday >= input.paidCap) lights.push({ key: "search", label: "가격 조회", level: "warn", text: `오늘 상한(${input.paidCap}번)에 닿아 자동 확인이 쉬고 있어요` });
  else if ((t.searchFail ?? 0) >= 5) lights.push({ key: "search", label: "가격 조회", level: "warn", text: `오늘 ${t.searchFail}번 실패했어요` });
  else if (input.left && input.projectedPaid !== null && input.projectedPaid > input.left.total) lights.push({ key: "search", label: "가격 조회", level: "warn", text: `이 속도면 이달 말 약 ${input.projectedPaid.toLocaleString("ko-KR")}번이라 제공량을 넘어요` });
  else lights.push({ key: "search", label: "가격 조회", level: "ok", text: (t.searchFail ?? 0) > 0 ? `정상 (오늘 실패 ${t.searchFail}번)` : "정상" });

  // AI
  if (t.aiFail === null) lights.push({ key: "ai", label: "AI", level: "off", text: "아직 세지 않아요" });
  else {
    const fail = t.aiFail ?? 0;
    const total = Math.max(1, t.ai ?? 0);
    const level = fail >= 3 && fail / total > 0.2 ? "bad" : fail > 0 ? "warn" : "ok";
    lights.push({ key: "ai", label: "AI", level, text: fail ? `오늘 ${t.ai ?? 0}번 중 ${fail}번 답을 못 받았어요` : "정상" });
  }

  // 이메일
  if (input.emailFailedToday === null) lights.push({ key: "email", label: "알림 이메일", level: "off", text: "확인하지 못했어요" });
  else lights.push({ key: "email", label: "알림 이메일", level: input.emailFailedToday > 0 ? "warn" : "ok", text: input.emailFailedToday > 0 ? `오늘 ${input.emailFailedToday}건 보내지 못했어요` : "정상" });

  return lights;
}
