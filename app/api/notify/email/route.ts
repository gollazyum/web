import { validDevice } from "@/lib/booking-watch";
import { contactEmail, removeContact, saveContact, validEmail } from "@/lib/notify";
import { supabaseOn } from "@/lib/supabase-server";

// 알림 받을 이메일 등록·해제. 이용자가 동의하고 직접 입력한 본인 이메일만 저장한다 (예약 확인서에서 뽑지 않는다)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (status: number, message: string) => Response.json({ error: "bad_request", message }, { status });

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { device?: unknown; email?: unknown; consent?: unknown; remove?: unknown } | null;
  if (!validDevice(body?.device)) return no(400, "다시 시도해 주세요");
  if (!supabaseOn()) return no(503, "지금은 이메일 알림을 설정할 수 없어요");
  try {
    if (body.remove === true) {
      await removeContact(body.device);
      return Response.json({ email: null });
    }
    if (body.consent !== true) return no(400, "이메일 알림 안내에 동의해 주세요");
    if (!validEmail(body.email)) return no(400, "이메일 주소를 확인해 주세요");
    await saveContact(body.device, body.email);
    return Response.json({ email: await contactEmail(body.device) });
  } catch {
    return no(502, "지금은 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요");
  }
}
