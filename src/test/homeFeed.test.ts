import { describe, expect, it } from "vitest";
import { buildLines, clinicList, dayNumber, isQuotable, pickQuote, productCards, rankLines, rotate, skinFigure, treatmentQuotes, type ClinicLink, type FeedOpinion, type FeedProduct } from "@/lib/homeFeed";

const product = (id: string, over: Partial<FeedProduct> = {}): FeedProduct => ({ id, name: `Product ${id}`, brand: "B", image_url: "x.jpg", category: "Skincare", subcategory: "Toner", product_family_name: null, ...over });
let next = 0;
const opinion = (product_id: string | null, sentiment: string, over: Partial<FeedOpinion> = {}): FeedOpinion => ({
  id: String(next++).padStart(5, "0"), product_id, brand: "B", product_family_name: null, sentiment, skin_type: null, platform: "reddit", confidence: "high", likes: 0,
  content: "My skin feels soft and calm after this", source_url: "https://r.example/1", disclosure: null, ...over,
});
const many = (n: number, id: string | null, sentiment: string, over: Partial<FeedOpinion> = {}) => Array.from({ length: n }, () => opinion(id, sentiment, over));

describe("lines", () => {
  it("joins shades and line-only opinions, and ignores rows that are not opinions", () => {
    const products = [product("a", { product_family_name: "Tint", image_url: null }), product("b", { product_family_name: "Tint" }), product("c")];
    const lines = buildLines(products, [...many(2, "a", "positive"), opinion("b", "negative"), opinion(null, "mixed", { product_family_name: "Tint" }), opinion("a", "neutral"), opinion("gone", "positive")]);
    const tint = lines.find((l) => l.name === "Tint")!;
    expect(tint).toMatchObject({ id: "a", shadeCount: 2, image: "x.jpg" });
    expect(tint.rows).toHaveLength(4);
    expect(lines.find((l) => l.id === "c")!.rows).toHaveLength(0);
  });
  it("shows a skin type % only from 10 opinions", () => {
    const [nine] = buildLines([product("a")], many(9, "a", "positive", { skin_type: "Dry" }));
    expect(skinFigure(nine, "dry")).toEqual({ n: 9, shares: null });
    const [ten] = buildLines([product("a")], many(10, "a", "positive", { skin_type: "dry" }));
    expect(skinFigure(ten, "dry").shares).toEqual({ rec: 100, no: 0, mix: 0, n: 10 });
  });
});

describe("quotes", () => {
  it("skips replies, questions, handles, links and ads", () => {
    for (const text of ["Same! It clung to my dry patches", "Is this any good for oily skin types", "Ask @someone about this toner please", "OP's results are what I was hoping for", "Too short"].map((t, i) => (i === 1 ? `${t}?` : t))) expect(isQuotable(text)).toBe(false);
    expect(isQuotable("It always pills under my makeup")).toBe(true);
    expect(pickQuote([opinion("a", "positive", { disclosure: ["#ad"] })], "positive", null)).toBeNull();
  });
  it("prefers the picked skin type, and says whose skin it was", () => {
    const rows = [opinion("a", "positive", { likes: 50 }), opinion("a", "positive", { skin_type: "oily", content: "Great on my very oily forehead all day" })];
    expect(pickQuote(rows, "positive", "oily")).toMatchObject({ text: "Great on my very oily forehead all day", source: "Reddit, oily skin" });
    expect(pickQuote(rows, "positive", null)!.source).toBe("Reddit");
    expect(pickQuote(rows, "positive", "dry")!.source).toBe("Reddit");
  });
});

describe("product cards", () => {
  const products = ["a", "b", "c", "d"].map((id) => product(id));
  const rows = [
    ...many(12, "a", "positive"), ...many(11, "a", "negative"), // split
    ...many(20, "b", "positive"), ...many(2, "b", "negative"),
    ...many(3, "c", "positive"), ...many(25, "c", "negative"), // most said no: never featured
    ...many(9, "d", "positive", { skin_type: "oily" }), opinion("d", "negative", { skin_type: "oily" }), // 10 in all
  ];
  const lines = buildLines(products, rows);
  it("features only products with enough opinions, both sides and no pile-on", () => {
    for (let day = 0; day < 6; day++) expect(productCards(lines, null, day).map((c) => c.id).sort()).toEqual(["a", "b"]);
    expect(productCards(lines, null, 0).find((c) => c.id === "a")!.kicker).toBe("People can't agree on this one");
  });
  it("puts a product with its own skin type % first", () => {
    const [first, second] = productCards(lines, "oily", 3);
    expect(first).toMatchObject({ id: "d", kicker: "Oily skin says", shares: { rec: 90, no: 10, mix: 0, n: 10 } });
    expect(second.note).toContain("No opinions from oily skin yet.");
  });
  it("changes at midnight in Los Angeles", () => {
    expect(dayNumber(new Date("2026-12-22T07:59:00Z")) + 1).toBe(dayNumber(new Date("2026-12-22T08:01:00Z")));
    expect(rotate([1, 2, 3], 4)).toEqual([2, 3, 1]);
  });
});

describe("ranking", () => {
  it("ranks by recommend %, then count, and lists the rest", () => {
    const products = [product("a"), product("b"), product("c"), product("d"), product("e", { subcategory: "Serum" })];
    const lines = buildLines(products, [...many(8, "a", "positive"), ...many(2, "a", "negative"), ...many(16, "b", "positive"), ...many(4, "b", "negative"), ...many(9, "c", "positive"), ...many(30, "e", "positive")]);
    const { ranked, unranked } = rankLines(lines, { category: "Skincare", subcategory: "Toner" });
    expect(ranked.map((l) => l.id)).toEqual(["b", "a"]);
    expect(unranked.map((l) => [l.id, l.n])).toEqual([["c", 9], ["d", 0]]);
  });
});

describe("treatments and clinics", () => {
  it("needs a story from each side", () => {
    const story = (verdict: string) => ({ id: verdict, verdict, content: "It smooths out my forehead and I love it", subreddit: "Skin", source_url: "https://r.example", tag_confidence: "high" });
    expect(treatmentQuotes([story("worth_it")], 1)).toBeNull();
    expect(treatmentQuotes([story("worth_it"), story("not_worth_it")], 1)!.no.source).toBe("r/Skin");
  });
  const link = (id: string, price: number | null, unit: string, over: { at?: string; caution?: string; url?: string; area?: string } = {}): ClinicLink => ({
    price_from: price, price_unit: unit, field_provenance: { price_from: { recorded_at: over.at ?? "2026-09-16", caution: over.caution, url: over.url } }, clinic: { id, name: `Clinic ${id}`, neighborhood: over.area ?? null },
  });
  const now = new Date("2026-12-22T00:00:00Z");
  it("compares one unit, counts a chain once and sorts by price", () => {
    const chain = { caution: "Chain-wide pricing page", url: "https://www.chain.com/pricing" };
    const list = clinicList([link("a", 150, "per_area"), link("b", 12, "per_unit"), link("c", 15, "per_unit", { ...chain, area: "South Park" }), link("d", 15, "per_unit", { ...chain, area: "Los Feliz" }), link("e", 8, "per_unit"), link("f", null, "per_unit")], now)!;
    expect(list.rows.map((r) => [r.id, r.price, r.area])).toEqual([["e", "$8 per unit", ""], ["b", "$12 per unit", ""], ["c", "$15 per unit", "Los Feliz and South Park"]]);
    expect(list).toMatchObject({ total: 6, pricedAt: "Sep 2026" });
  });
  it("keeps an old price with its date, and never shows one without a date", () => {
    expect(clinicList([link("a", 100, "per_session", { at: "2025-01-01" })], now)).toMatchObject({ rows: [{ id: "a", price: "$100 per session" }], pricedAt: "Jan 2025" });
    expect(clinicList([link("a", 100, "per_session", { at: "unknown" })], now)).toEqual({ rows: [], total: 1, pricedAt: null });
    expect(clinicList([], now)).toBeNull();
  });
});
