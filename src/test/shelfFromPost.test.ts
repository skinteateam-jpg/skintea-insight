import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { planShelfRows, shelfSectionOf, shelfStatusForVerdict } from "@/lib/shelfFromPost";

const item = (over: Partial<Parameters<typeof planShelfRows>[0][number]> = {}) => ({
  productId: "p1", freeName: null, shade: null, verdict: "Repurchased", isPr: false, ...over,
});

describe("Look Tea items on My Shelf", () => {
  it("puts Wouldn't repurchase in Tried, not for me and every other verdict in Using", () => {
    expect(shelfStatusForVerdict("Wouldn't repurchase")).toBe("tossed");
    for (const verdict of ["Repurchased", "Would buy again", "On the fence"]) expect(shelfStatusForVerdict(verdict)).toBeNull();
    expect(shelfSectionOf("tossed")).toBe("tried");
    expect(shelfSectionOf(null)).toBe("using");
    expect(shelfSectionOf("testing")).toBe("using");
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
