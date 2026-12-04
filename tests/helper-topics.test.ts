import { describe, expect, it } from "vitest";
import { HELPER_TOPICS, PRODUCTS, SITUATIONS, topicById, topicsOf } from "@/lib/helper-topics";
import { TAB_PATH, tabOf } from "@/lib/trip-url";

describe("도우미 할 일 목록", () => {
  it("id가 겹치지 않고, 할 일마다 보낼 문장이 있다", () => {
    const ids = HELPER_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of HELPER_TOPICS) expect(t.examples.length).toBeGreaterThan(0);
  });
  it("상황 3개 × 상품 4개 모두 최소 하나씩 있다", () => {
    for (const s of SITUATIONS) for (const p of PRODUCTS) expect(topicsOf(s.id, p.id).length).toBeGreaterThan(0);
  });
  it("예약·결제를 대신 해 준다고 말하지 않는다", () => {
    for (const t of HELPER_TOPICS) expect(`${t.title} ${t.desc}`).not.toMatch(/대신 (예약|결제|취소)|예약해 드|결제해 드/);
  });
  it("topicById는 없는 id면 null", () => {
    expect(topicById("compare")?.prod).toBe("stay");
    expect(topicById("nope")).toBeNull();
  });
});

describe("둘러보기 주소", () => {
  it("/browse는 둘러보기 탭", () => {
    expect(TAB_PATH.browse).toBe("/browse");
    expect(tabOf("/browse")).toBe("browse");
    expect(tabOf("/chat")).toBe("chat");
  });
});
