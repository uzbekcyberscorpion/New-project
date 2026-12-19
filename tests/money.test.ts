import { describe, expect, it } from "vitest";
import { allocate, dec, sum } from "@/server/money";
import { computeLandedCosts } from "@/server/shipments";

describe("allocate", () => {
  it("taqsimlangan summalar yig'indisi aynan umumiy summaga teng", () => {
    const parts = allocate("100.00", [1, 1, 1]);
    expect(parts.map((p) => p.toFixed(2))).toEqual(["33.34", "33.33", "33.33"]);
    expect(sum(parts).toFixed(2)).toBe("100.00");
  });

  it("og'irlik bo'yicha proporsional", () => {
    const parts = allocate("1000", ["100", "300"]);
    expect(parts.map((p) => p.toFixed(2))).toEqual(["250.00", "750.00"]);
  });

  it("og'irliklar nol bo'lsa teng taqsimlaydi", () => {
    expect(sum(allocate("10", [0, 0, 0])).toFixed(2)).toBe("10.00");
  });

  it("ko'p tasodifiy holatlarda tiyin yo'qolmaydi", () => {
    for (let i = 0; i < 500; i++) {
      const total = (Math.random() * 1e7).toFixed(2);
      const weights = Array.from({ length: 1 + Math.floor(Math.random() * 20) }, () => (Math.random() * 1000).toFixed(3));
      const parts = allocate(total, weights);
      expect(sum(parts).toFixed(2)).toBe(dec(total).toFixed(2));
      expect(parts.every((p) => p.greaterThanOrEqualTo(0))).toBe(true);
    }
  });

  it("manfiy og'irlikni rad etadi", () => {
    expect(() => allocate("10", [1, -1])).toThrow();
  });
});

describe("computeLandedCosts", () => {
  it("qiymat bo'yicha taqsimlash", () => {
    // A: 100 dona × 2 USD = 200 USD; B: 50 dona × 12 USD = 600 USD; kurs 12 000
    // Qo'shimcha xarajat 1 600 000 so'm: A ga 25%, B ga 75%
    const r = computeLandedCosts(
      [
        { quantity: dec(100), unitPrice: dec(2) },
        { quantity: dec(50), unitPrice: dec(12) },
      ],
      dec(12000),
      dec(1600000),
      "by_value",
    );
    expect(r[0]!.allocatedCost.toFixed(2)).toBe("400000.00");
    expect(r[1]!.allocatedCost.toFixed(2)).toBe("1200000.00");
    expect(r[0]!.landedUnitCost.toFixed(2)).toBe("28000.00"); // 24 000 + 4 000
    expect(r[1]!.landedUnitCost.toFixed(2)).toBe("168000.00"); // 144 000 + 24 000
  });

  it("miqdor bo'yicha taqsimlash", () => {
    const r = computeLandedCosts(
      [
        { quantity: dec(100), unitPrice: dec(2) },
        { quantity: dec(300), unitPrice: dec(1) },
      ],
      dec(1),
      dec(400),
      "by_quantity",
    );
    expect(r[0]!.allocatedCost.toFixed(2)).toBe("100.00");
    expect(r[1]!.allocatedCost.toFixed(2)).toBe("300.00");
    expect(r[0]!.landedUnitCost.toFixed(2)).toBe("3.00");
  });
});
