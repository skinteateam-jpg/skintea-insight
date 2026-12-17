import { describe, expect, it } from "vitest";
import { cheaperLabel, insteadOfChoices, insteadOfOptions } from "@/lib/postInsteadOf";

describe("insteadOfOptions", () => {
  it("keeps each catalog product once, in order, and skips typed ones", () => {
    const rows = [
      { id: "a", name: "Lip Oil", brand: "Dior", price: 40 },
      { id: null, name: "Typed balm" },
      { id: "b", name: " ", price: null },
      { id: "a", name: "Lip Oil", brand: "Dior", price: 40 },
    ];
    expect(insteadOfOptions(rows)).toEqual([
      { id: "a", name: "Lip Oil", brand: "Dior", price: 40 },
      { id: "b", name: "Product", brand: null, price: null },
    ]);
  });
  it("never offers a product as a replacement for itself", () => {
    const options = insteadOfOptions([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
    expect(insteadOfChoices(options, "a").map((o) => o.id)).toEqual(["b"]);
    expect(insteadOfChoices(options, null).map((o) => o.id)).toEqual(["a", "b"]);
  });
});

describe("cheaperLabel", () => {
  it("says how much less when both prices are known and it is cheaper", () => {
    expect(cheaperLabel(28, 40)).toBe("Cheaper · $12 less");
    expect(cheaperLabel(9.5, 12)).toBe("Cheaper · $2.50 less");
  });
  it("says nothing when a price is missing, equal or higher", () => {
    expect(cheaperLabel(null, 40)).toBeNull();
    expect(cheaperLabel(28, undefined)).toBeNull();
    expect(cheaperLabel(40, 40)).toBeNull();
    expect(cheaperLabel(50, 40)).toBeNull();
    expect(cheaperLabel(0, 40)).toBeNull();
  });
});
