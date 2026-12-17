import { beforeEach, describe, expect, it } from "vitest";
import { clearAllHistory } from "@/lib/clear-history";

// 간단한 메모리 저장소 (테스트 환경에 localStorage가 없을 수 있어서)
function mem(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("기록 지우기", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", { value: mem(), configurable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: mem(), configurable: true });
  });

  it("지켜보는 예약을 묶는 기기 번호는 남기고 나머지 서비스 저장만 지운다", () => {
    localStorage.setItem("tb-device-v1", "dev-123");
    localStorage.setItem("tb-saved", "[1]");
    localStorage.setItem("gollazyum:recent", "x");
    localStorage.setItem("other-site", "keep");
    sessionStorage.setItem("tb-cache", "y");
    expect(clearAllHistory()).toBe(3);
    expect(localStorage.getItem("tb-device-v1")).toBe("dev-123");
    expect(localStorage.getItem("tb-saved")).toBeNull();
    expect(localStorage.getItem("other-site")).toBe("keep");
    expect(sessionStorage.getItem("tb-cache")).toBeNull();
  });
});
