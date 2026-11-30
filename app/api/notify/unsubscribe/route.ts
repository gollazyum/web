import { siteConfig } from "@/config/siteConfig";
import { removeByToken } from "@/lib/notify";
import { supabaseOn } from "@/lib/supabase-server";

// 이메일 속 '그만 받기' 링크: 그 이메일 주소를 지운다 (로그인 없이 링크의 임의 값으로 찾는다)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const page = (msg: string) =>
  new Response(
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>이메일 알림</title></head><body style="font-family:sans-serif;padding:32px 16px;line-height:1.6"><p>${msg}</p><p><a href="${siteConfig.url}/trips">내 여행으로 가기</a></p></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(t) || !supabaseOn()) return page("이미 해제됐거나 잘못된 링크예요.");
  try {
    const gone = await removeByToken(t);
    return page(gone.length ? "이메일 알림을 그만 받도록 해제했어요. 저장된 이메일 주소도 지웠어요." : "이미 해제된 이메일이에요.");
  } catch {
    return page("지금은 처리하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
  }
}
