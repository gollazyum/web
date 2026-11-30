import { ADMIN_COOKIE, ADMIN_COOKIE_DAYS, adminPassword, adminToken, passwordOk, tooManyTries } from "@/lib/admin-auth";

// 관리자 화면 로그인 (form POST). 맞으면 쿠키를 담고 /admin 으로, 틀리면 /admin?e=… 로 돌려보낸다
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const back = (req: Request, e?: string) => new URL(`/admin${e ? `?e=${e}` : ""}`, req.url);

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "-";
  if (tooManyTries(ip)) return Response.redirect(back(req, "wait"), 303);
  const form = await req.formData().catch(() => null);
  const pw = adminPassword();
  if (!pw) return Response.redirect(back(req, "off"), 303);
  if (!passwordOk(form?.get("password"))) return Response.redirect(back(req, "bad"), 303);
  const res = Response.redirect(back(req), 303);
  const headers = new Headers(res.headers);
  headers.append("Set-Cookie", `${ADMIN_COOKIE}=${adminToken(pw)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ADMIN_COOKIE_DAYS * 86_400}`);
  return new Response(null, { status: 303, headers });
}
