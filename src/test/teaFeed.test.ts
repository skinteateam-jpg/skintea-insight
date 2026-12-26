import { describe, expect, it } from "vitest";
import { arrangeFeed, cardVerdict, hotScore, masonryColumns, rankFeed, sameSkinType, type FeedCard, type FeedScore } from "@/lib/teaFeed";

const now = new Date("2026-12-26T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

describe("hotScore", () => {
  it("counts a comment twice and falls with age", () => {
    expect(hotScore(0, 1, hoursAgo(0), now)).toBeCloseTo(hotScore(2, 0, hoursAgo(0), now));
    expect(hotScore(5, 0, hoursAgo(1), now)).toBeGreaterThan(hotScore(5, 0, hoursAgo(48), now));
  });
  it("lets a fresh post with a little heat pass an old post with more", () => {
    expect(hotScore(3, 1, hoursAgo(2), now)).toBeGreaterThan(hotScore(40, 10, hoursAgo(24 * 14), now));
  });
  it("gives a new post with no reactions a place", () => {
    expect(hotScore(0, 0, hoursAgo(0), now)).toBeGreaterThan(0);
  });
});

const s = (id: string, hot: number, affinity = 0, createdAt = "2026-12-20T00:00:00Z"): FeedScore => ({ id, hot, affinity, createdAt });

describe("rankFeed", () => {
  it("is the heat order with no taste", () => {
    expect(rankFeed([s("a", 1), s("b", 3), s("c", 2)])).toEqual(["b", "c", "a"]);
  });
  it("breaks ties by newer first, then id", () => {
    expect(rankFeed([s("a", 1, 0, "2026-12-01T00:00:00Z"), s("b", 1, 0, "2026-12-02T00:00:00Z")])).toEqual(["b", "a"]);
  });
  it("boosts posts that match the member's taste", () => {
    expect(rankFeed([s("plain", 2), s("liked", 1.5, 1)])[0]).toBe("liked");
  });
  it("keeps every 5th slot for a post outside the taste, and lists every post once", () => {
    const scores = [s("m1", 10, 1), s("m2", 9, 1), s("m3", 8, 1), s("m4", 7, 1), s("m5", 6, 1), s("m6", 5, 1), s("x1", 1), s("x2", 0.5)];
    const order = rankFeed(scores);
    expect(order[4]).toBe("x1");
    expect(order[9]).toBeUndefined();
    expect(new Set(order).size).toBe(scores.length);
    expect(order).toHaveLength(scores.length);
  });
  it("fills explore slots from the ranked list when nothing is outside the taste", () => {
    expect(rankFeed([s("a", 5, 1), s("b", 4, 1), s("c", 3, 1), s("d", 2, 1), s("e", 1, 1)])).toEqual(["a", "b", "c", "d", "e"]);
  });
});

const card = (id: string, hasPicture: boolean, isSpill = false): FeedCard => ({ id, hasPicture, isSpill });

describe("arrangeFeed", () => {
  it("puts a full width Spill after every 6 cards", () => {
    const cards = [...Array.from({ length: 12 }, (_, i) => card(`p${i}`, true)), card("s1", false, true), card("s2", false, true)];
    const blocks = arrangeFeed(cards);
    expect(blocks.map((b) => b.type)).toEqual(["grid", "wide", "grid", "wide"]);
    expect(blocks[0]).toEqual({ type: "grid", cards: ["p0", "p1", "p2", "p3", "p4", "p5"] });
  });
  it("pulls a picture post forward after 3 text cards in a row", () => {
    const blocks = arrangeFeed([card("t1", false), card("t2", false), card("t3", false), card("t4", false), card("p1", true)]);
    expect(blocks).toEqual([{ type: "grid", cards: ["t1", "t2", "t3", "p1", "t4"] }]);
  });
  it("keeps text cards when there is no picture post to pull", () => {
    expect(arrangeFeed([card("t1", false), card("t2", false), card("t3", false), card("t4", false)])).toEqual([{ type: "grid", cards: ["t1", "t2", "t3", "t4"] }]);
  });
  it("holds leftover spills back while more posts can still load", () => {
    expect(arrangeFeed([card("p1", true), card("s1", false, true)], false)).toEqual([{ type: "grid", cards: ["p1"] }]);
  });
  it("keeps a spill with a picture in the grid, and shows leftover spills at the end", () => {
    const blocks = arrangeFeed([card("sp", true, true), card("s1", false, true), card("s2", false, true)]);
    expect(blocks).toEqual([{ type: "grid", cards: ["sp"] }, { type: "wide", id: "s1" }, { type: "wide", id: "s2" }]);
  });
});

describe("masonryColumns", () => {
  it("puts each card in the shorter column", () => {
    const [left, right] = masonryColumns([{ id: "a", h: 3 }, { id: "b", h: 1 }, { id: "c", h: 1 }, { id: "d", h: 2 }], (c) => c.h);
    expect(left.map((c) => c.id)).toEqual(["a"]);
    expect(right.map((c) => c.id)).toEqual(["b", "c", "d"]);
  });
});

describe("cardVerdict", () => {
  it("uses the post's verdict, then the one product's, then a count", () => {
    expect(cardVerdict("Repurchased", ["On the fence"])).toBe("Repurchased");
    expect(cardVerdict(null, [null, "Would buy again"])).toBe("Would buy again");
    expect(cardVerdict(null, ["Repurchased", "On the fence", null])).toBe("2 products rated");
    expect(cardVerdict("  ", [])).toBeNull();
  });
});

describe("sameSkinType", () => {
  it("matches only when both are known", () => {
    expect(sameSkinType("Oily", "oily")).toBe(true);
    expect(sameSkinType(null, "Oily")).toBe(false);
    expect(sameSkinType("Dry", "Oily")).toBe(false);
  });
});
