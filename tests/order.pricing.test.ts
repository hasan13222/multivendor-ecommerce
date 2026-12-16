import { describe, expect, it } from "vitest";
import { splitByShop } from "../src/app/modules/order/order.pricing";

describe("splitByShop", () => {
  it("gives one shop the whole total", () => {
    expect(splitByShop([{ shopId: "a", price: 10, qty: 2 }], 2300)).toEqual([{ shopId: "a", cents: 2300 }]);
  });

  it("splits in proportion to each shop's subtotal and always adds up to the total", () => {
    const parts = splitByShop(
      [
        { shopId: "a", price: 1, qty: 1 },
        { shopId: "b", price: 1, qty: 1 },
        { shopId: "c", price: 1, qty: 1 },
      ],
      1000
    );
    expect(parts.map((p) => p.cents)).toEqual([333, 333, 334]);
    expect(parts.reduce((sum, p) => sum + p.cents, 0)).toBe(1000);
  });
});
