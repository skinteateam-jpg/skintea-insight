import { describe, expect, it } from "vitest";
import { howLongRank, similarProducts, sortReviews, type ReviewRow } from "@/lib/productReviews";

const r = (postId: string, over: Partial<ReviewRow> = {}): ReviewRow => ({
  postId, verdict: "Would buy again", howLong: null, isPr: false, skinType: null, createdAt: "2026-12-01", ...over,
});

describe("sortReviews", () => {
  it("puts the viewer's skin type first, then the longest use, then the newest", () => {
    const rows = [
      r("a", { skinType: "dry", howLong: "Used it up" }),
      r("b", { skinType: "oily", howLong: "First try", createdAt: "2026-12-02" }),
      r("c", { skinType: "oily", howLong: "3+ months" }),
      r("d", { skinType: "oily", howLong: "First try", createdAt: "2026-12-05" }),
      r("e", { skinType: "combination" }),
    ];
    expect(sortReviews(rows, "Oily").map((x) => x.postId)).toEqual(["c", "d", "b", "a", "e"]);
  });
  it("orders by use then date when the viewer has no skin type", () => {
    expect(sortReviews([r("a"), r("b", { howLong: "1 month" })], null).map((x) => x.postId)).toEqual(["b", "a"]);
  });
  it("leaves out Just got it and unrated items, and counts a post once", () => {
    const rows = [r("a", { verdict: "Just got it" }), r("b", { verdict: null }), r("c"), r("c", { verdict: "On the fence" })];
    expect(sortReviews(rows, null).map((x) => [x.postId, x.verdict])).toEqual([["c", "Would buy again"]]);
  });
  it("ranks how long", () => {
    expect(howLongRank("Used it up")).toBeGreaterThan(howLongRank("3+ months"));
    expect(howLongRank(null)).toBe(-1);
  });
});

describe("similarProducts", () => {
  const i = (postId: string, position: number, productId: string | null, similarToPosition: number | null = null) =>
    ({ postId, position, productId, similarToPosition });
  it("finds pairs in both directions and counts posts", () => {
    const items = [
      i("p1", 1, "X"), i("p1", 2, "A", 1), i("p1", 3, "B", 1),
      i("p2", 1, "A"), i("p2", 2, "X", 1),
      i("p3", 1, "Y"), i("p3", 2, "Z", 1),
    ];
    expect(similarProducts("X", items)).toEqual([{ productId: "A", postIds: ["p1", "p2"] }, { productId: "B", postIds: ["p1"] }]);
  });
  it("ignores typed products, broken links, chains and a product paired with itself", () => {
    const items = [
      i("p1", 1, "X"), i("p1", 2, null, 1), i("p1", 3, "C", 9),
      i("p2", 1, "X", 2), i("p2", 2, "D", 3), i("p2", 3, "E"),
      i("p3", 1, "X"), i("p3", 2, "X", 1),
    ];
    expect(similarProducts("X", items)).toEqual([]);
  });
});

describe("sortReviews with answers", () => {
  it("keeps several answers on one question apart by key", () => {
    const rows = [r("q", { key: "answer:1" }), r("q", { key: "answer:2" }), r("q", { key: "answer:2" })];
    expect(sortReviews(rows, null).map((x) => x.key)).toEqual(["answer:1", "answer:2"]);
  });
});
