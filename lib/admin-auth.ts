import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// 관리자 화면(/admin) 잠금. 비밀번호는 Vercel 환경변수 ADMIN_PASSWORD 에만 둔다 (12자 이상).
// 맞게 넣으면 비밀번호로 만든 서명을 쿠키(httpOnly)에 30일 담는다. 비밀번호를 바꾸면 예전 쿠키는 모두 풀린다
export const ADMIN_COOKIE = "tb_admin";
export const ADMIN_COOKIE_DAYS = 30;
export const ADMIN_MIN_LEN = 12;

export function adminPassword(): string | null {
  const p = process.env.ADMIN_PASSWORD ?? "";
  return p.length >= ADMIN_MIN_LEN ? p : null;
}

export function adminToken(password: string): string {
  return createHmac("sha256", password).update("tb-admin-v1").digest("hex");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function passwordOk(input: unknown): boolean {
  const p = adminPassword();
  return !!p && typeof input === "string" && same(adminToken(input), adminToken(p));
}

export function cookieOk(value: string | undefined): boolean {
  const p = adminPassword();
  return !!p && !!value && same(value, adminToken(p));
}

// 비밀번호 틀림: 한 접속 주소당 10분에 8번까지 (서버 메모리)
const tries = new Map<string, { n: number; reset: number }>();
export function tooManyTries(ip: string, now = Date.now()): boolean {
  const e = tries.get(ip);
  if (!e || e.reset < now) {
    if (tries.size > 5000) tries.clear();
    tries.set(ip, { n: 1, reset: now + 10 * 60_000 });
    return false;
  }
  e.n += 1;
  return e.n > 8;
}
