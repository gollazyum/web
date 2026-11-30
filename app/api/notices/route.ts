import { validDevice } from "@/lib/booking-watch";
import { contactEmail, noticesOf } from "@/lib/notify";
import { supabaseOn } from "@/lib/supabase-server";

// 가격 지킴이 알림함: 이 기기의 최근 알림 20개와 알림 받을 이메일(가린 모양). Supabase만 읽는다 (외부 검색 호출 없음)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { device?: unknown } | null;
  if (!validDevice(body?.device)) return Response.json({ error: "bad_request" }, { status: 400 });
  const emailReady = !!process.env.RESEND_API_KEY && !!process.env.NOTIFY_FROM_EMAIL;
  if (!supabaseOn()) return Response.json({ notices: [], email: null, emailReady });
  const [notices, email] = await Promise.all([noticesOf(body.device).catch(() => []), contactEmail(body.device).catch(() => null)]);
  return Response.json({ notices, email, emailReady });
}
