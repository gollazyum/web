import { describe, expect, it } from "vitest";
import { commaWon } from "@/components/trip/BookingRegister";

describe("commaWon", () => {
  it("세 자리마다 쉼표를 넣는다", () => {
    expect(commaWon("320000")).toBe("320,000");
    expect(commaWon("1234567")).toBe("1,234,567");
  });
  it("숫자 아닌 글자는 버리고 빈 값은 빈 값", () => {
    expect(commaWon("32만0000원")).toBe("320,000");
    expect(commaWon("")).toBe("");
  });
});
