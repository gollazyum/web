import { describe, expect, it } from "vitest";
import { chatExamples, nextMonthKst } from "@/lib/chat-examples";

describe("chatExamples", () => {
  it("한국 시간 기준 다음 달을 쓴다", () => {
    expect(nextMonthKst(new Date("2026-12-24T12:00:00Z"))).toBe(1);
    expect(nextMonthKst(new Date("2026-03-31T16:00:00Z"))).toBe(5); // 한국은 이미 4월 1일
    expect(nextMonthKst(new Date("2026-06-10T00:00:00Z"))).toBe(7);
  });
  it("첫 예시에 다음 달이 들어간다", () => {
    expect(chatExamples(new Date("2026-12-24T12:00:00Z"))[0]).toBe("1월 오사카 2박, 30만 원 안에서 역 가까운 곳");
  });
});

import { HELPER_TOPICS } from "@/lib/helper-topics";

describe("도우미 할 일 예시", () => {
  it("예시에 나오는 달은 모두 다음 달이다 (지난 날짜 예시 없음)", () => {
    const m = nextMonthKst();
    for (const t of HELPER_TOPICS) {
      for (const e of t.examples ?? []) {
        for (const hit of e.matchAll(/(\d{1,2})월/g)) expect(Number(hit[1])).toBe(m);
      }
    }
  });
});
