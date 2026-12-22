import { describe, expect, it } from "vitest";

import { resolveSavedSkinType } from "@/lib/skinPick";
import {
  familyKey, pageOf, parseSkinParam, rankForSkin, skinCardLines, skinSortLabel, skinStatsByFamily, type SkinStat, type SkinTagRow,
} from "@/lib/skinSearch";

const tags = (productId: string, skin: string | null, pos: number, neg = 0, mix = 0, other = 0): SkinTagRow[] => [
  ...Array.from({ length: pos }, () => ({ product_id: productId, sentiment: "positive", skin_type: skin })),
  ...Array.from({ length: neg }, () => ({ product_id: productId, sentiment: "negative", skin_type: skin })),
  ...Array.from({ length: mix }, () => ({ product_id: productId, sentiment: "mixed", skin_type: skin })),
  ...Array.from({ length: other }, () => ({ product_id: productId, sentiment: "neutral", skin_type: skin })),
];

const row = (id: string, family: string | null = null) => ({ id, product_family_name: family });
const families = (ids: string[]) => new Map(ids.map((id) => [id, id]));

describe("skin type numbers per product family", () => {
  it("shows a percentage at 10 reviews and none at 9", () => {
    const stats = skinStatsByFamily([...tags("nine", "oily", 9), ...tags("ten", "oily", 8, 2)], "oily", families(["nine", "ten"]));
    expect(stats.get("nine")).toEqual({ pos: 9, total: 9, pct: null });
    expect(stats.get("ten")).toEqual({ pos: 8, total: 10, pct: 80 });
  });

  it("counts mixed reviews in the total and ignores rows that are not opinions", () => {
    const stats = skinStatsByFamily(tags("p", "dry", 6, 2, 2, 5), "dry", families(["p"]));
    expect(stats.get("p")).toEqual({ pos: 6, total: 10, pct: 60 });
  });

  it("excludes rows with no skin type, another skin type or a type outside the five", () => {
    const rows = [
      ...tags("p", null, 20), ...tags("p", "acne", 20), ...tags("p", "acne-prone", 20), ...tags("p", "mature", 20),
      ...tags("p", "dry", 20), ...tags("p", "oily skin", 20), ...tags("p", "Oily", 2), ...tags("p", "oily", 1),
    ];
    expect(skinStatsByFamily(rows, "oily", families(["p"])).get("p")).toEqual({ pos: 3, total: 3, pct: null });
  });

  it("adds up the shades of one family and skips products outside the catalog list", () => {
    const familyOf = new Map([["shade-a", "Fam"], ["shade-b", "Fam"]]);
    const stats = skinStatsByFamily([...tags("shade-a", "oily", 6), ...tags("shade-b", "oily", 3, 1), ...tags("inactive", "oily", 30)], "oily", familyOf);
    expect(stats.get(familyKey(row("shade-a", "Fam")))).toEqual({ pos: 9, total: 10, pct: 90 });
    expect(stats.size).toBe(1);
  });
});

describe("<Type> skin reviews first order", () => {
  const stat = (pos: number, total: number): SkinStat => ({ pos, total, pct: total >= 10 ? Math.round((pos / total) * 100) : null });

  it("puts 10+ reviews first by percentage, then 1 to 9 by count, then the rest in Popular order", () => {
    const popular = ["none1", "few3", "ten70", "few8", "none2", "twenty90", "ten90", "few1"].map((id) => row(id));
    const stats = new Map<string, SkinStat>([
      ["few3", stat(3, 3)], ["ten70", stat(7, 10)], ["few8", stat(1, 8)], ["twenty90", stat(18, 20)], ["ten90", stat(9, 10)], ["few1", stat(1, 1)],
    ]);
    expect(rankForSkin(popular, stats).map((r) => r.id)).toEqual(["twenty90", "ten90", "ten70", "few8", "few3", "few1", "none1", "none2"]);
  });

  it("never ranks 1 to 9 reviews by percentage: 1 of 8 comes before 3 of 3", () => {
    const stats = new Map<string, SkinStat>([["a", stat(3, 3)], ["b", stat(1, 8)]]);
    expect(rankForSkin([row("a"), row("b")], stats).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("keeps Popular order for ties and never hides a product", () => {
    const popular = ["p1", "p2", "p3", "p4", "p5"].map((id) => row(id));
    const stats = new Map<string, SkinStat>([["p4", stat(8, 10)], ["p2", stat(8, 10)], ["p5", stat(2, 4)], ["p3", stat(4, 4)]]);
    const ranked = rankForSkin(popular, stats).map((r) => r.id);
    expect(ranked).toEqual(["p2", "p4", "p3", "p5", "p1"]);
    expect([...ranked].sort()).toEqual(["p1", "p2", "p3", "p4", "p5"]);
  });

  it("ranks across pages, not inside a page: the best product on Popular page 3 is first on page 1", () => {
    const popular = Array.from({ length: 60 }, (_, i) => row(`p${i + 1}`));
    const stats = new Map<string, SkinStat>([["p55", stat(19, 20)], ["p30", stat(5, 6)], ["p2", stat(6, 10)]]);
    const ranked = rankForSkin(popular, stats);
    expect(pageOf(ranked, 1, 24).slice(0, 4).map((r) => r.id)).toEqual(["p55", "p2", "p30", "p1"]);
    expect(pageOf(ranked, 2, 24)[0]?.id).toBe("p23");
    expect(pageOf(ranked, 3, 24)).toHaveLength(12);
    const pages = [1, 2, 3].flatMap((page) => pageOf(ranked, page, 24).map((r) => r.id));
    expect(new Set(pages).size).toBe(60);
  });

  it("reads a family's numbers through the family name", () => {
    const stats = new Map<string, SkinStat>([["Fam", stat(9, 10)]]);
    expect(rankForSkin([row("x"), row("rep", "Fam")], stats).map((r) => r.id)).toEqual(["rep", "x"]);
  });
});

describe("card wording", () => {
  it("10 or more: percentage and count", () => {
    expect(skinCardLines("oily", { pos: 8, total: 10, pct: 80 })).toEqual({ primary: "Oily: 80% recommend", secondary: "10 oily skin reviews", muted: false });
    expect(skinCardLines("sensitive", { pos: 9, total: 12, pct: 75 })).toEqual({ primary: "Sensitive: 75% recommend", secondary: "12 sensitive skin reviews", muted: false });
  });

  it("1 to 9: raw counts only, never a percentage", () => {
    const nine = skinCardLines("oily", { pos: 6, total: 9, pct: null });
    expect(nine).toEqual({ primary: "6 of 9 oily skin reviews recommend", secondary: null, muted: false });
    expect(nine.primary).not.toContain("%");
    expect(skinCardLines("oily", { pos: 6, total: 8, pct: null }).primary).toBe("6 of 8 oily skin reviews recommend");
  });

  it("uses the singular for 1 review", () => {
    expect(skinCardLines("dry", { pos: 1, total: 1, pct: null }).primary).toBe("1 of 1 dry skin review recommends");
    expect(skinCardLines("dry", { pos: 0, total: 1, pct: null }).primary).toBe("0 of 1 dry skin review recommends");
  });

  it("0 reviews: a muted line, for a missing or empty number alike", () => {
    expect(skinCardLines("oily", undefined)).toEqual({ primary: "No oily skin reviews yet", secondary: null, muted: true });
    expect(skinCardLines("normal", { pos: 0, total: 0, pct: null }).primary).toBe("No normal skin reviews yet");
  });

  it("never says react, for sensitive skin either", () => {
    const lines = [skinCardLines("sensitive", { pos: 2, total: 12, pct: 17 }), skinCardLines("sensitive", { pos: 1, total: 3, pct: null }), skinCardLines("sensitive", null)];
    for (const line of lines) expect(`${line.primary} ${line.secondary ?? ""}`.toLowerCase()).not.toContain("react");
  });

  it("names the sort", () => {
    expect(skinSortLabel("combination")).toBe("Combination skin reviews first");
  });
});

describe("skin type in the URL and in the browser", () => {
  it("accepts only the five types", () => {
    expect(parseSkinParam("oily")).toBe("oily");
    expect(parseSkinParam(" Sensitive ")).toBe("sensitive");
    for (const value of ["acne-prone", "acne", "mature", "", "all", null, undefined, 3]) expect(parseSkinParam(value)).toBeUndefined();
  });

  it("the latest explicit pick wins over a stored quiz result; the quiz result fills in when there is no pick", () => {
    const quiz = JSON.stringify({ skinType: "dry" });
    expect(resolveSavedSkinType("oily", quiz)).toBe("oily");
    expect(resolveSavedSkinType(null, quiz)).toBe("dry");
    expect(resolveSavedSkinType("acne-prone", quiz)).toBe("dry");
    expect(resolveSavedSkinType(null, null)).toBeNull();
    expect(resolveSavedSkinType(null, "not json")).toBeNull();
  });
});

describe("browse with a skin type (server side, in-memory client)", () => {
  type FakeOptions = { families: number; tags: SkinTagRow[]; failTags?: boolean };
  // Popular order is p1, p2, ... The RPC never returns more than 100 rows per call, like the real one.
  function fakeClient({ families: count, tags: tagRows, failTags }: FakeOptions) {
    const calls = { rpc: 0 };
    const all = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, product_family_name: null, name: `P${i + 1}`, total_count: count }));
    const query = (result: { data: unknown; error: unknown }) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "ilike", "in", "not", "order", "eq", "or"]) chain[method] = () => chain;
      chain["range"] = () => Promise.resolve(result);
      chain["then"] = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
      return chain;
    };
    return {
      calls,
      client: {
        rpc: (_name: string, args: { p_offset: number; p_limit: number }) => {
          calls.rpc += 1;
          return Promise.resolve({ data: all.slice(args.p_offset, args.p_offset + Math.min(args.p_limit, 100)), error: null });
        },
        from: (table: string) => table === "social_review_tags"
          ? query(failTags ? { data: null, error: { message: "boom" } } : { data: tagRows, error: null })
          : query({ data: all.map((r) => ({ id: r.id, product_family_name: null })), error: null }),
      } as never,
    };
  }

  it("ranks the whole list before cutting a page, reading every 100-row page of the RPC", async () => {
    const { browseForSkin } = await import("@/lib/browse.server");
    const fake = fakeClient({ families: 250, tags: [...tags("p240", "oily", 9, 1), ...tags("p130", "oily", 2, 1)] });
    const page1 = await browseForSkin(fake.client, { sort: "skin", page: 1, pageSize: 24, skin: "oily" });
    expect(fake.calls.rpc).toBe(3);
    expect(page1.total).toBe(250);
    expect(page1.ranked).toBe(true);
    expect(page1.rows.slice(0, 3).map((r) => r.id)).toEqual(["p240", "p130", "p1"]);
    expect(page1.stats).toEqual({ p240: { pos: 9, total: 10, pct: 90 }, p130: { pos: 2, total: 3, pct: null } });
    const last = await browseForSkin(fake.client, { sort: "skin", page: 11, pageSize: 24, skin: "oily" });
    expect(last.rows).toHaveLength(10);
    expect(last.rows.at(-1)?.id).toBe("p250");
  });

  it("another sort keeps its order and still carries the skin type numbers", async () => {
    const { browseForSkin } = await import("@/lib/browse.server");
    const fake = fakeClient({ families: 30, tags: tags("p20", "oily", 12) });
    const result = await browseForSkin(fake.client, { sort: "popular", page: 1, pageSize: 24, skin: "oily" });
    expect(result.ranked).toBe(false);
    expect(result.rows[0]?.id).toBe("p1");
    expect(result.stats).toEqual({ p20: { pos: 12, total: 12, pct: 100 } });
  });

  it("when the skin type numbers cannot be read: normal results and no numbers at all, never 'no reviews'", async () => {
    const { browseForSkin } = await import("@/lib/browse.server");
    const fake = fakeClient({ families: 30, tags: [], failTags: true });
    const result = await browseForSkin(fake.client, { sort: "skin", page: 1, pageSize: 24, skin: "oily" });
    expect(result.stats).toBeNull();
    expect(result.ranked).toBe(false);
    expect(result.total).toBe(30);
    expect(result.rows.map((r) => r.id).slice(0, 2)).toEqual(["p1", "p2"]);
  });
});
