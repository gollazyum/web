import { describe, expect, it } from "vitest";
import { cheapestBacks } from "@/lib/flights";

describe("cheapestBacks", () => {
  it("가격 낮은 순 3개, 0원·잘못된 값은 뺀다", () => {
    const list = [{ price: 248000 }, { price: 236000 }, { price: 0 }, { price: 189000 }, { price: NaN }, { price: 176000 }];
    expect(cheapestBacks(list).map((o) => o.price)).toEqual([176000, 189000, 236000]);
  });
  it("원래 배열은 바꾸지 않는다", () => {
    const list = [{ price: 3 }, { price: 1 }];
    cheapestBacks(list);
    expect(list.map((o) => o.price)).toEqual([3, 1]);
  });
});
