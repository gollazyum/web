import { validDevice } from "@/lib/booking-watch";
import { markRead } from "@/lib/notify";
import { supabaseOn } from "@/lib/supabase-server";

// 알림함을 열면 이 기기의 안 읽은 알림을 읽음으로
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { device?: unknown } | null;
  if (!validDevice(body?.device)) return Response.json({ error: "bad_request" }, { status: 400 });
  if (supabaseOn()) await markRead(body.device).catch(() => {});
  return Response.json({ ok: true });
}
