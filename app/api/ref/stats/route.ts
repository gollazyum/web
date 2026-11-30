import { validRef } from "@/lib/referral";
import { sb, supabaseOn } from "@/lib/supabase-server";

// 내 초대 코드로 들어온 방문·등록 수 (코드는 그 브라우저만 안다)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  if (!validRef(body?.code)) return Response.json({ error: "bad_request" }, { status: 400 });
  if (!supabaseOn()) return Response.json({ visit: 0, join: 0 });
  try {
    const rows = await sb<{ kind: string; n: number }[]>(`referral_counts?code=eq.${body.code}&select=kind,n`);
    const sum = (k: string) => rows.filter((r) => r.kind === k).reduce((a, r) => a + r.n, 0);
    return Response.json({ visit: sum("visit"), join: sum("join") });
  } catch {
    return Response.json({ visit: 0, join: 0 });
  }
}
