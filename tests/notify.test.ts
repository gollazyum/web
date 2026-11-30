import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { maskEmail, quietHours, validEmail } from "@/lib/notify";

describe("이메일 알림", () => {
  it("한국 시간 21시~9시는 보내지 않는다", () => {
    expect(quietHours(Date.parse("2026-12-01T01:00:00Z"))).toBe(false); // 10시
    expect(quietHours(Date.parse("2026-12-01T12:30:00Z"))).toBe(true); // 21:30
    expect(quietHours(Date.parse("2026-11-30T23:00:00Z"))).toBe(true); // 8시
  });
  it("이메일 검사·가리기", () => {
    expect(validEmail("me@example.com")).toBe(true);
    expect(validEmail("me@ex")).toBe(false);
    expect(maskEmail("abcdef@gmail.com")).toBe("ab****@gmail.com");
    expect(maskEmail("ab@x.kr")).toBe("ab*@x.kr");
  });
});
