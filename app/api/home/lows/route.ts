import { BASE_WINDOW_DAYS, homeLows, RECENT_MAX_AGE_DAYS, type HistoryRow, type RecentRow } from "@/lib/usual-price";
import { kstToday } from "@/lib/price-history-rows";
import { sb, supabaseOn } from "@/lib/supabase-server";

// 홈 '평소보다 낮은 숙소': hotel_price_history 에 이미 쌓인 기록만 읽는다 (외부 유료 검색 호출 0회).
// 오늘·어제(한국 날짜, 48시간 안쪽) 기록된 성인 2명 숙소 가격 중, 그 기록일 바로 전 7일 창 평균보다 10% 이상 낮은 곳.
// 창 안 기록이 5일치가 안 되면 빼고, 규칙은 lib/usual-price.ts homeLows 한 곳 (2026-12-07 수정 2-4)
export const runtime = "nodejs";

const CANDIDATES = 40;
const LOWS_CACHE = "public, s-maxage=600, stale-while-revalidate=3600";
const LOWS_CDN = "max-age=600, stale-while-revalidate=3600";

export async function GET() {
  // [2026-12-07 수정 3/4] 정상 응답은 CDN 엣지에 10분 두고, 그 뒤 1시간까지는 옛 응답을 바로 주면서 뒤에서 새로 만든다.
  // Vercel 은 s-maxage 를 엣지에서 쓰고 브라우저로 가는 머리글에서는 지우므로(브라우저에는 'public'만 보인다) Vercel-CDN-Cache-Control 도 같이 둔다.
  // 실패·빈 설정 응답은 no-store (빈 목록이 엣지에 남지 않게)
  const headers = { "Cache-Control": LOWS_CACHE, "CDN-Cache-Control": LOWS_CDN, "Vercel-CDN-Cache-Control": LOWS_CDN };
  if (!supabaseOn()) return Response.json({ items: [] }, { headers: { "Cache-Control": "no-store" } });
  try {
    const today = kstToday();
    const dayBefore = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    const since = dayBefore(RECENT_MAX_AGE_DAYS);
    const rq = new URLSearchParams({
      select: "property_token,hotel_name,place,stay_date,recorded_at,nights,total_krw,is_weekend",
      adults: "eq.2",
      recorded_at: `gte.${since}`,
      stay_date: `gt.${today}`,
      place: "not.is.null",
      total_krw: "gt.0", // 빈 가격 행(NULL·0)은 빼고 (2026-12-02 D-12)
      order: "recorded_at.desc",
      limit: "1000",
    });
    const recent = (await sb<RecentRow[]>(`hotel_price_history?${rq}`)) ?? [];
    // 숙소마다 1박이 가장 낮은 기록 하나만 후보로
    const low = new Map<string, number>();
    for (const r of recent) {
      const v = (r.total_krw ?? Infinity) / r.nights;
      if (v < (low.get(r.property_token) ?? Infinity)) low.set(r.property_token, v);
    }
    const tokens = [...low.entries()].sort((a, b) => a[1] - b[1]).slice(0, CANDIDATES).map(([t]) => t);
    if (!tokens.length) return Response.json({ items: [] }, { headers });
    const hq = new URLSearchParams({
      select: "property_token,recorded_at,nights,total_krw,is_weekend",
      adults: "eq.2",
      // 평소 가격 창: 가장 이른 '지금 가격' 기록일 전 7일까지면 충분하다
      recorded_at: `gte.${dayBefore(RECENT_MAX_AGE_DAYS + BASE_WINDOW_DAYS)}`,
      property_token: `in.(${tokens.map((t) => `"${t.replace(/"/g, "")}"`).join(",")})`,
      total_krw: "gt.0",
      limit: "5000",
    });
    const history = (await sb<(HistoryRow & { property_token: string })[]>(`hotel_price_history?${hq}`)) ?? [];
    const set = new Set(tokens);
    return Response.json({ items: homeLows(recent.filter((r) => set.has(r.property_token)), history, 6, today) }, { headers });
  } catch {
    return Response.json({ items: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
