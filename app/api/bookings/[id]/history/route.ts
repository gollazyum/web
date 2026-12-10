import { dailyLows, validDevice } from "@/lib/booking-watch";
import { agesOf, byId } from "@/lib/booking-watch-server";
import { sb, supabaseOn } from "@/lib/supabase-server";

// 예약 상세 '가격 변화' 계단 그래프용 하루별 최저 총액.
// hotel_price_history 의 확인가(verified) 줄만 읽는다 (외부 유료 검색 호출 0회).
// 같은 숙소 · 같은 체크인 · 같은 박 수 · 같은 성인 수만. 아동이 있는 예약은 기록 조건이 달라 비운다
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID = /^[0-9a-f-]{36}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!supabaseOn()) return Response.json({ points: [] });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { device?: unknown } | null;
  if (!ID.test(id) || !validDevice(body?.device)) return Response.json({ error: "bad_request" }, { status: 400 });
  try {
    const row = await byId(id, body.device);
    if (!row) return Response.json({ error: "not_found" }, { status: 404 });
    if (agesOf(row).length) return Response.json({ points: [] });
    const nights = Math.round((Date.parse(`${row.check_out}T00:00:00Z`) - Date.parse(`${row.check_in}T00:00:00Z`)) / 86_400_000);
    const q = new URLSearchParams({
      select: "recorded_at,total_krw",
      property_token: `eq.${row.property_token}`,
      stay_date: `eq.${row.check_in}`,
      nights: `eq.${nights}`,
      adults: `eq.${row.adults}`,
      price_kind: "eq.verified",
      total_krw: "gt.0",
      order: "recorded_at.asc",
      limit: "200",
    });
    const rows = (await sb<{ recorded_at: string; total_krw: number | null }[]>(`hotel_price_history?${q}`)) ?? [];
    return Response.json({ points: dailyLows(rows) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ points: [] });
  }
}
