// 초대 링크 (?ref=코드). 로그인 없이: 내 코드는 이 브라우저에서 만든 임의 8글자, 들어온 코드는 이 브라우저에 한 번만 기록한다
export const REF_CODE = /^[a-z0-9]{8}$/;
export const validRef = (v: unknown): v is string => typeof v === "string" && REF_CODE.test(v);
export const MY_REF_KEY = "tb-ref-mine-v1"; // 내 초대 코드
export const FROM_REF_KEY = "tb-ref-from-v1"; // 나를 초대한 코드 (처음 들어올 때 한 번)
export const JOINED_KEY = "tb-ref-joined-v1"; // 초대받은 브라우저가 첫 등록을 알렸는지

export function newRefCode(rand: () => number = Math.random): string {
  const a = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from({ length: 8 }, () => a[Math.floor(rand() * a.length)]).join("");
}

export function shareUrl(base: string, code: string): string {
  return `${base.replace(/\/$/, "")}/?ref=${code}`;
}
