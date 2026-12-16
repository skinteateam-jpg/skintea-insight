import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { planShelfRows, ratedShelfSources, reboughtPositions, shelfSectionOf, shelfStatusForVerdict } from "@/lib/shelfFromPost";

const item = (over: Partial<Parameters<typeof planShelfRows>[0][number]> = {}) => ({
  productId: "p1", freeName: null, shade: null, verdict: "Repurchased", isPr: false, ...over,
});

describe("Look Tea items on My Shelf", () => {
  it("puts Wouldn't repurchase in Tried, not for me and every other verdict in Using", () => {
    expect(shelfStatusForVerdict("Wouldn't repurchase")).toBe("tossed");
    for (const verdict of ["Repurchased", "Would buy again", "On the fence", "Just got it"]) expect(shelfStatusForVerdict(verdict)).toBeNull();
    expect(shelfSectionOf("tossed")).toBe("tried");
    expect(shelfSectionOf(null)).toBe("using");
    expect(shelfSectionOf("testing")).toBe("using");
  });

  it("sends only rated products to the shelf, Just got it included", () => {
    const sources = ratedShelfSources([
      item({ productId: "p1", verdict: "Repurchased" }),
      { ...item({ productId: "p2" }), verdict: null },
      item({ productId: "p3", verdict: "Just got it" }),
    ]);
    expect(sources.map((source) => source.productId)).toEqual(["p1", "p3"]);
    expect(planShelfRows(sources, []).map((row) => row.productId)).toEqual(["p1", "p3"]);
  });

  it("skips an item already on the shelf with the same product and shade", () => {
    const rows = planShelfRows([item({ shade: "Beige " })], [{ product_id: "p1", product_name: "Cushion", shade: "beige" }]);
    expect(rows).toEqual([]);
  });

  it("keeps a different shade of the same product as a separate row", () => {
    const rows = planShelfRows([item({ shade: "Ivory" })], [{ product_id: "p1", product_name: "Cushion", shade: "Beige" }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.shade).toBe("Ivory");
  });

  it("matches free-text items by name and copies PR", () => {
    const existing = [{ product_id: null, product_name: "Mystery Tint", shade: null }];
    expect(planShelfRows([item({ productId: null, freeName: "mystery tint" })], existing)).toEqual([]);
    const rows = planShelfRows([item({ productId: null, freeName: "New Balm", isPr: true, verdict: "Wouldn't repurchase" })], existing);
    expect(rows).toEqual([{ productId: null, freeName: "New Balm", shade: null, status: "tossed", isPr: true }]);
  });

  it("adds the same item only once per post", () => {
    expect(planShelfRows([item(), item()], [])).toHaveLength(1);
  });
});

describe("PR items the author bought again", () => {
  const item = (position: number, product_id: string | null, shade: string | null, is_pr: boolean, free_name: string | null = null) =>
    ({ position, product_id, free_name, shade, is_pr });

  it("marks only the PR item with the same product and shade", () => {
    const items = [item(1, "blush", "Piggy", true), item(2, "blush", "Toasted Teddy", true), item(3, "tint", null, false), item(4, null, null, true, "Brow Gel")];
    const rows = [
      { product_id: "blush", product_name: "Pocket Blush", shade: " piggy " },
      { product_id: "tint", product_name: "Lip Tint", shade: null },
      { product_id: null, product_name: "brow gel", shade: null },
    ];
    expect([...reboughtPositions(items, rows)]).toEqual([1, 4]);
  });

  it("marks nothing when the author has no bought-again rows", () => {
    expect(reboughtPositions([item(1, "blush", "Piggy", true)], []).size).toBe(0);
  });
});

it("adds Just got it to Using without making it a top pick", () => {
  expect(planShelfRows([item({ verdict: "Just got it" })], [])[0]?.status).toBeNull();
  expect(shelfSectionOf(shelfStatusForVerdict("Just got it"))).toBe("using");
});
