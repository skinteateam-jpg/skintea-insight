import { describe, expect, it } from "vitest";
import { chipOf, matchesSearch, tileLabel, tileSource, tileText } from "@/lib/teaGrid";

describe("tea grid", () => {
  it("chips come from products, then conversation kinds", () => {
    expect(chipOf("B1", [{ productId: "a", category: "Skincare" }, { productId: "b", category: "Lip" }])).toBe("Makeup");
    expect(chipOf("C4", [{ productId: "a", category: "Suncare" }])).toBe("Skincare");
    expect(chipOf("B1", [{ slot: "lips" }])).toBe("Makeup");
    expect(chipOf("D1", [])).toBe("Spill");
    expect(chipOf("D2", [])).toBe("Spill");
    expect(chipOf("C5", [])).toBeNull();
    expect(chipOf("C1", [{ productId: "a", category: "Fragrance" }])).toBeNull();
  });
  it("labels: Question always, others only without a picture", () => {
    expect(tileLabel("D1", true)).toBe("Question");
    expect(tileLabel("D1", false)).toBe("Question");
    for (const kind of ["D2", "C4", "C5", "C5T", "C1", "C3", "B1", "A2", "quote", null]) expect(tileLabel(kind, false, "tip")).toBeNull();
  });
  it("tile text and source", () => {
    expect(tileText("  Hi ", "body")).toBe("Hi");
    expect(tileText(null, "a\n b")).toBe("a b");
    expect(tileText(null, "x".repeat(100), 10)).toBe("xxxxxxxxx…");
    expect(tileSource("x")).toBe("from X");
    expect(tileSource("tiktok")).toBeNull();
  });
  it("search needs every word", () => {
    const post = { title: "Toasty look", body: "", hashtags: ["fall"], username: "mia", products: [{ name: "Glazing Milk", brand: "Rhode" }] };
    expect(matchesSearch(post, "rhode toasty")).toBe(true);
    expect(matchesSearch(post, "#fall")).toBe(true);
    expect(matchesSearch(post, "rhode dior")).toBe(false);
    expect(matchesSearch(post, "  ")).toBe(true);
  });
});
