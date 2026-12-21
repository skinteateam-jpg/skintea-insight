import { describe, expect, it } from "vitest";
import { classifyPost, POST_KINDS, showTipChip, type ClassifyInput, type ClassifyProduct } from "@/lib/postKind";

const cat = (category: string, subcategory: string | null = null): ClassifyProduct => ({ category, subcategory, slot: null });
const typed = (slot: string | null): ClassifyProduct => ({ category: null, slot, typed: true });
const post = (over: Partial<ClassifyInput> = {}): ClassifyInput => ({
  linkOwner: null, products: [], title: "Date night", caption: "", isTip: false, ...over,
});

describe("classifyPost", () => {
  it("makes someone else's link a quote whatever else is on the post", () => {
    expect(classifyPost(post({ linkOwner: "other" }))).toBe("quote");
    expect(classifyPost(post({ linkOwner: "other", products: [cat("Lip")] }))).toBe("quote");
    expect(classifyPost(post({ linkOwner: "other", title: "Is this worth it?" }))).toBe("quote");
  });

  it("is B1 when an own post has at least one Makeup product", () => {
    expect(classifyPost(post({ products: [cat("Lip")] }))).toBe("B1");
    expect(classifyPost(post({ linkOwner: "mine", products: [cat("Lip")] }))).toBe("B1");
    expect(classifyPost(post({ products: [cat("Lip"), cat("Skincare"), cat("Skincare"), cat("Skincare")] }))).toBe("B1");
    expect(classifyPost(post({ products: [cat("Lip"), cat("Body")] }))).toBe("B1");
  });

  it.each([
    ["1 Skincare", [cat("Skincare")], "C1"],
    ["1 Suncare", [cat("Suncare")], "C1"],
    ["Body alone", [cat("Body")], "C1"],
    ["Device alone", [cat("Device")], "C1"],
    ["a Goods brush alone", [cat("Goods", "Brush")], "C1"],
    ["unknown category alone", [cat("Supplements")], "C1"],
    ["Fragrance + Body", [cat("Fragrance"), cat("Body")], "C2"],
    ["Skincare + Suncare", [cat("Skincare"), cat("Suncare")], "C2"],
    ["2 Skincare", [cat("Skincare"), cat("Skincare")], "C2"],
  ] as const)("own post with no Makeup: %s", (_label, products, kind) => {
    expect(classifyPost(post({ products: [...products] }))).toBe(kind);
  });

  it("keeps a product post a product post when its title is a question", () => {
    expect(classifyPost(post({ title: "Anyone else love this?", products: [cat("Skincare")] }))).toBe("C1");
  });

  it("reads a typed product's department from its slot", () => {
    expect(classifyPost(post({ products: [typed("skin_prep")] }))).toBe("C1");
    expect(classifyPost(post({ products: [typed("brows")] }))).toBe("B1");
    expect(classifyPost(post({ products: [typed("tools")] }))).toBe("C1");
    expect(classifyPost(post({ products: [typed("other")] }))).toBe("C1");
    expect(classifyPost(post({ products: [typed(null), typed("other")] }))).toBe("C2");
  });

  it("classifies a post with no products by question, then tip", () => {
    expect(classifyPost(post({ title: "Does retinol purge?" }))).toBe("D1");
    expect(classifyPost(post({ caption: "Has anyone tried this?  " }))).toBe("D1");
    expect(classifyPost(post({ title: "どれがいい？" }))).toBe("D1");
    expect(classifyPost(post({ title: "Why? Because it works" }))).toBe("D2");
    expect(classifyPost(post({ title: "Does retinol purge?", isTip: true }))).toBe("D1");
    expect(classifyPost(post({ isTip: true }))).toBe("C5");
    // A tip with products is still a tip (2026-12-20).
    expect(classifyPost(post({ isTip: true, products: [{ category: "Blush" } as ClassifyProduct] }))).toBe("C5");
    expect(classifyPost(post())).toBe("D2");
  });

  it("ignores ratings today and only returns allowed kinds", () => {
    for (const verdict of [null, "Just got it", "Repurchased", "Wouldn't repurchase"]) {
      expect(classifyPost(post({ products: [{ ...cat("Skincare"), verdict }] }))).toBe("C1");
    }
    expect([...POST_KINDS].sort()).toEqual(["A1", "A2", "B1", "B3", "C1", "C2", "C3", "C4", "C5", "C5T", "D1", "D2", "quote"]);
  });
});

describe("This is a tip chip", () => {
  const base = { linkOwner: null, productCount: 0, title: "Layer thin to thick", caption: "" } as const;
  it("is offered only on an own post with no products that is not a question", () => {
    expect(showTipChip(base)).toBe(true);
    expect(showTipChip({ ...base, linkOwner: "mine" })).toBe(true);
    expect(showTipChip({ ...base, linkOwner: "other" })).toBe(false);
    expect(showTipChip({ ...base, productCount: 1 })).toBe(true);
    expect(showTipChip({ ...base, title: "Thin to thick?" })).toBe(false);
    expect(showTipChip({ ...base, caption: "Right? " })).toBe(true);
  });
});

describe("classifyPost stage 3a kinds", () => {
  it("is C3 when a post has a Similar pair, even with makeup", () => {
    expect(classifyPost(post({ products: [cat("Lip"), cat("Lip")], hasSimilar: true }))).toBe("C3");
    expect(classifyPost(post({ products: [cat("Skincare"), cat("Skincare")], hasSimilar: true }))).toBe("C3");
  });
  it("needs two products for C3", () => {
    expect(classifyPost(post({ products: [cat("Lip")], hasSimilar: true }))).toBe("B1");
  });
  it("keeps someone else's link a quote even with pairs or a routine", () => {
    expect(classifyPost(post({ linkOwner: "other", products: [cat("Lip"), cat("Lip")], hasSimilar: true }))).toBe("quote");
    expect(classifyPost(post({ linkOwner: "other", products: [cat("Skincare"), cat("Skincare")], hasRoutine: true }))).toBe("quote");
  });
  it("is C4 for a skincare routine of two or more", () => {
    expect(classifyPost(post({ products: [cat("Skincare"), cat("Suncare")], hasRoutine: true }))).toBe("C4");
    expect(classifyPost(post({ products: [cat("Skincare"), cat("Skincare"), cat("Body")], hasRoutine: true }))).toBe("C4");
  });
  it("lets makeup win over a routine", () => {
    expect(classifyPost(post({ products: [cat("Lip"), cat("Skincare"), cat("Skincare")], hasRoutine: true }))).toBe("B1");
  });
  it("ignores a routine flag with fewer than two skincare products", () => {
    expect(classifyPost(post({ products: [cat("Skincare"), cat("Body")], hasRoutine: true }))).toBe("C2");
  });
  it("lists C3 and C4 as allowed kinds", () => {
    expect(POST_KINDS).toContain("C3");
    expect(POST_KINDS).toContain("C4");
  });
});

describe("classifyPost stage 3b connections", () => {
  it("is C5T when an own post is connected to a tip", () => {
    expect(classifyPost(post({ connection: { kind: "tip" } }))).toBe("C5T");
    expect(classifyPost(post({ connection: { kind: "tip" }, products: [cat("Lip")], title: "Did it work?" }))).toBe("C5T");
  });
  it("is B3 for a recreation and A2 for a guess on a look page", () => {
    expect(classifyPost(post({ connection: { kind: "look", intent: "tried" }, products: [cat("Lip")] }))).toBe("B3");
    expect(classifyPost(post({ connection: { kind: "look", intent: "guess" }, products: [cat("Lip")] }))).toBe("A2");
    expect(classifyPost(post({ connection: { kind: "look", intent: "tried" } }))).toBe("B3");
  });
  it("keeps someone else's link a quote even when connected", () => {
    expect(classifyPost(post({ linkOwner: "other", connection: { kind: "tip" } }))).toBe("quote");
  });
  it("lets a connection win over pairs and routines", () => {
    expect(classifyPost(post({ connection: { kind: "look", intent: "tried" }, products: [cat("Lip"), cat("Lip")], hasSimilar: true }))).toBe("B3");
  });
  it("ignores a null connection", () => {
    expect(classifyPost(post({ connection: null, products: [cat("Lip")] }))).toBe("B1");
  });
});

describe("A1: a makeup artist's client work", () => {
  it("is A1 only when marked and with makeup; otherwise the usual kind", () => {
    const blush = { category: "Lip" } as ClassifyProduct;
    expect(classifyPost(post({ clientWork: true, products: [blush] }))).toBe("A1");
    expect(classifyPost(post({ clientWork: true, products: [] }))).not.toBe("A1");
    expect(classifyPost(post({ clientWork: false, products: [blush] }))).toBe("B1");
    expect(classifyPost(post({ clientWork: true, linkOwner: "other", products: [blush] }))).toBe("quote");
  });
});

describe("Review this", () => {
  it("one product opened from a product page is a review, even a makeup one", () => {
    const lip = { category: "Lip" } as ClassifyProduct;
    expect(classifyPost(post({ fromReview: true, products: [lip] }))).toBe("C1");
    expect(classifyPost(post({ fromReview: false, products: [lip] }))).toBe("B1");
    expect(classifyPost(post({ fromReview: true, products: [lip, { category: "Base Makeup" } as ClassifyProduct] }))).toBe("B1");
  });
});

describe("client work is never a tip result", () => {
  it("a tip connection wins over client work", () => {
    const lip = { category: "Lip" } as ClassifyProduct;
    expect(classifyPost(post({ clientWork: true, products: [lip], connection: { kind: "tip" } }))).toBe("C5T");
    expect(classifyPost(post({ clientWork: true, products: [lip], connection: { kind: "look", intent: "tried" } }))).toBe("A1");
  });
});
