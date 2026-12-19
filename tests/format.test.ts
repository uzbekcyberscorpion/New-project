import { describe, expect, it } from "vitest";
import { fmt, money } from "@/lib/format";

describe("fmt", () => {
  it("to'g'ri yaxlitlaydi va guruhlaydi", () => {
    expect(fmt("232826.087000")).toBe("232 826.09");
    expect(fmt("1234567.005")).toBe("1 234 567.01");
    expect(fmt("12750.000000")).toBe("12 750");
    expect(fmt("-1500.5")).toBe("-1 500.50");
    expect(fmt("-0.001")).toBe("0");
    expect(fmt("100.000", 3)).toBe("100");
    expect(fmt(null)).toBe("—");
    expect(money("99.999", "USD")).toBe("100 USD");
  });
});
