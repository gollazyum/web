import { describe, expect, it } from "vitest";
import { HOME_FAQ } from "@/lib/home-info";
import { ALERT_MIN_WON, DEVICE_MAX, FAR_EVERY_MS, MID_EVERY_MS, NEAR_EVERY_MS } from "@/lib/booking-watch";

// 자주 묻는 질문의 숫자가 실제 지켜보기 규칙과 어긋나지 않게
const a = (q: string) => HOME_FAQ.find((f) => f.q === q)?.a ?? "";
const H = 3_600_000;

describe("자주 묻는 질문 숫자", () => {
  it("알림 기준 금액과 지켜보기 개수", () => {
    expect(a("지켜보기는 무엇인가요?")).toContain(`${ALERT_MIN_WON.toLocaleString("ko-KR")}원`);
    expect(a("예약은 몇 개까지 지켜볼 수 있나요?")).toContain(`${DEVICE_MAX}개`);
  });
  it("확인 간격", () => {
    expect(FAR_EVERY_MS / H).toBe(72);
    expect(MID_EVERY_MS / H).toBe(24);
    expect(NEAR_EVERY_MS / H).toBe(8);
    const t = a("가격은 얼마나 자주 다시 확인하나요?");
    expect(t).toContain("3일에 한 번");
    expect(t).toContain("하루에 한 번");
    expect(t).toContain("8시간마다");
  });
  it("'하루 4번' 같은 고정 횟수를 쓰지 않는다", () => {
    expect(HOME_FAQ.some((f) => f.a.includes("하루 4번"))).toBe(false);
  });
});
