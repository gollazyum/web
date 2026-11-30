import "server-only";
import { dailyCap } from "./paid-usage";
import { checkSearchUsage, type UsageSummary } from "./search-usage";
import { sb, sbCount, supabaseOn } from "./supabase-server";
import { buildDays, kstMidnightIso, rangeDays, type DayRow, type StatRow } from "./admin-days";

// 관리자 화면(/admin)에 보일 숫자를 모은다. 모두 숫자만 읽고 이름·이메일·기기 번호는 화면에 보내지 않는다.
// 하나가 실패해도 나머지는 보인다 (그 칸만 '-')

export type AdminStats = {
  days: DayRow[];
  watchActive: number | null;
  watchTotal: number | null;
  watchToday: number | null;
  contacts: number | null;
  noticesTotal: number | null;
  emailsSent: number | null;
  paidCap: number;
  left: UsageSummary | null;
  statsReady: boolean; // site_daily_stats 테이블이 있는지 (SQL 실행 전이면 false)
  db: boolean;
};

const safe = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

export async function loadAdminStats(n: number, now = Date.now()): Promise<AdminStats> {
  const dayList = rangeDays(n, now);
  const fromDay = dayList[0];
  const today = dayList[dayList.length - 1];
  const fromIso = encodeURIComponent(kstMidnightIso(fromDay));
  const todayIso = encodeURIComponent(kstMidnightIso(today));
  const db = supabaseOn();
  const none = Promise.resolve(null);

  const [stats, usage, bookings, notices, refs, watchActive, watchTotal, watchToday, contacts, noticesTotal, emailsSent, left] = await Promise.all([
    db ? safe(sb<StatRow[]>(`site_daily_stats?day=gte.${fromDay}&select=day,metric,n&limit=5000`)) : none,
    db ? safe(sb<{ usage_date: string; paid_check_count: number }[]>(`daily_api_usage?usage_date=gte.${fromDay}&select=usage_date,paid_check_count`)) : none,
    db ? safe(sb<{ created_at: string }[]>(`watched_bookings?created_at=gte.${fromIso}&select=created_at&limit=20000`)) : none,
    db ? safe(sb<{ created_at: string }[]>(`watch_notices?created_at=gte.${fromIso}&select=created_at&limit=20000`)) : none,
    db ? safe(sb<{ day: string; kind: string; n: number }[]>(`referral_counts?day=gte.${fromDay}&select=day,kind,n&limit=5000`)) : none,
    db ? safe(sbCount("watched_bookings?status=eq.active")) : none,
    db ? safe(sbCount("watched_bookings")) : none,
    db ? safe(sbCount(`watched_bookings?created_at=gte.${todayIso}`)) : none,
    db ? safe(sbCount("notify_contacts")) : none,
    db ? safe(sbCount("watch_notices")) : none,
    db ? safe(sbCount("watch_notices?email_status=eq.sent")) : none,
    checkSearchUsage().catch(() => null),
  ]);

  return {
    days: buildDays(dayList, { stats, usage, bookings, notices, refs }),
    watchActive,
    watchTotal,
    watchToday,
    contacts,
    noticesTotal,
    emailsSent,
    paidCap: dailyCap(),
    left,
    statsReady: stats !== null,
    db,
  };
}
