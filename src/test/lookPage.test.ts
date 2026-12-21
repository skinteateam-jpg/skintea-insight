import { describe, expect, it } from "vitest";
import {
  addedByNote, canCreatePersonName, cleanCredits, creditLines, lookPageTitle, pageProductSteps, pageSourceLine, personNameKey,
  countReviewsByProduct, personSlug, reviewCountLabel, seeAllLooksLabel, showAddGuess, splitPersonFromName, type PageItem,
} from "@/lib/lookPage";

const item = (over: Partial<PageItem>): PageItem => ({
  postId: "q1", postKind: "quote", position: 1, slot: "lips", productId: "p1", freeName: null, shade: null, isPr: false, ...over,
});

describe("titles and people", () => {
  it("builds Person · Occasion, person alone, or the fallback", () => {
    expect(lookPageTitle("Sabrina  Carpenter", "Coachella 2024", "x")).toBe("Sabrina Carpenter · Coachella 2024");
    expect(lookPageTitle("Zendaya", "", "x")).toBe("Zendaya");
    expect(lookPageTitle(null, "Met Gala", " Old  name ")).toBe("Old name");
  });
  it("keys and slugs names", () => {
    expect(personNameKey("Sabrina Carpenter")).toBe(personNameKey(" sabrina-carpenter "));
    expect(personSlug("Beyoncé Knowles")).toBe("beyonce-knowles");
    expect(personNameKey("Zoë Kravitz² №5")).toBe("zoëkravitz5");
    expect(personNameKey("İstanbul Kız")).toBe("i\u0307stanbulkız");
    expect(personSlug("宇多田")).toBeNull();
    expect(canCreatePersonName("A")).toBe(false);
    expect(canCreatePersonName("Zendaya")).toBe(true);
  });
  it("says See all with the first name", () => {
    expect(seeAllLooksLabel("Sabrina Carpenter")).toBe("See all of Sabrina's looks ›");
    expect(seeAllLooksLabel("Doja Cat")).toBe("See all of Doja's looks ›");
    expect(seeAllLooksLabel("Jess")).toBe("See all of Jess' looks ›");
  });
  it("finds a known person at the start of a typed look name, longest first, whole words only", () => {
    const people = [{ name: "Sabrina" }, { name: "Sabrina Carpenter" }, { name: "Zen" }];
    expect(splitPersonFromName("Sabrina Carpenter Coachella 2024", people)).toEqual({ person: { name: "Sabrina Carpenter" }, occasion: "Coachella 2024" });
    expect(splitPersonFromName("sabrina carpenter · Grammys", people)?.occasion).toBe("Grammys");
    expect(splitPersonFromName("Zendaya Met Gala", people)).toBeNull();
    expect(splitPersonFromName("Sabrina Carpenter", people)).toEqual({ person: { name: "Sabrina Carpenter" }, occasion: null });
  });
});

describe("credits and lines", () => {
  it("keeps only filled credits in order", () => {
    expect(cleanCredits({ hair: "  @h ", makeup: "", styling: "@s" })).toEqual({ hair: "@h", styling: "@s" });
    expect(cleanCredits({})).toBeNull();
    expect(creditLines({ styling: "@s", makeup: "@m", other: "x" })).toEqual(["Makeup by @m", "Styling by @s"]);
    expect(creditLines(null)).toEqual([]);
  });
  it("names the source of the list", () => {
    expect(pageSourceLine({ breakdown: { author: "cgonzalezbeauty", platform: "tiktok" }, guessers: [] })).toBe("From @cgonzalezbeauty's caption on TikTok");
    expect(pageSourceLine({ breakdown: null, guessers: ["jen", "jen", "amy"] })).toBe("Guessed by @jen and 1 other");
    expect(pageSourceLine({ breakdown: null, guessers: [] })).toBeNull();
  });
  it("uses the adder's own first line, else facts only", () => {
    expect(addedByNote({ caption: "\nHer MUA spilled everything\nmore", productCount: 3, prCount: 0, fromVideo: true })).toEqual({ text: "Her MUA spilled everything", quoted: true });
    expect(addedByNote({ caption: "", productCount: 12, prCount: 4, fromVideo: true })).toEqual({ text: "12 products from this video · 4 are sponsored", quoted: false });
    expect(addedByNote({ caption: null, productCount: 0, prCount: 0, fromVideo: false })).toBeNull();
  });
  it("labels review counts only when there are some", () => {
    expect(reviewCountLabel(0)).toBeNull();
    expect(reviewCountLabel(1)).toBe("1 review");
  });
});

describe("products by step", () => {
  it("lists the newest breakdown in step order, 2 per step then more, once each", () => {
    const items = [
      item({ position: 1, slot: "lips", productId: "l1" }), item({ position: 2, slot: "lips", productId: "l2" }),
      item({ position: 3, slot: "lips", productId: "l3" }), item({ position: 4, slot: "base", productId: "b1" }),
      item({ postId: "q0", position: 1, slot: "lips", productId: "l1" }),
      item({ postId: "g1", postKind: "A2", slot: "eyes", productId: "e1" }),
    ];
    const steps = pageProductSteps(items, ["q1", "q0"]);
    expect(steps.map((step) => step.key)).toEqual(["base", "lips"]);
    expect(steps[1].shown.map((row) => row.item.productId)).toEqual(["l1", "l2"]);
    expect(steps[1].more.map((row) => row.item.productId)).toEqual(["l3"]);
    expect(showAddGuess(steps, true)).toBe(true);
    expect(showAddGuess(steps, false)).toBe(false);
  });
  it("on a guesses-only page counts how many guesses name each product", () => {
    const items = [
      item({ postId: "g1", postKind: "A2", productId: "x" }), item({ postId: "g2", postKind: "A2", productId: "y" }),
      item({ postId: "g3", postKind: "A2", productId: "y" }), item({ postId: "g3", postKind: "A2", productId: null, freeName: " " }),
    ];
    const steps = pageProductSteps(items, []);
    expect(steps[0].shown.map((row) => [row.item.productId, row.guessedBy])).toEqual([["y", 2], ["x", 1]]);
  });
  it("keeps a shade as its own row and typed names as Not on Skintea rows", () => {
    const items = [item({ productId: "l1", shade: "A" }), item({ position: 2, productId: "l1", shade: "B" }), item({ position: 3, productId: null, freeName: "Mystery gloss" })];
    const steps = pageProductSteps(items, ["q1"], 5);
    expect(steps[0].shown).toHaveLength(3);
  });
});

describe("review counts", () => {
  it("counts one review per post and per answer, never Just got it", () => {
    const counted = (v: string | null) => !!v && v !== "Just got it";
    const counts = countReviewsByProduct(
      [{ productId: "a", postId: "1", verdict: "Repurchased" }, { productId: "a", postId: "1", verdict: "Repurchased" }, { productId: "a", postId: "2", verdict: "Just got it" }, { productId: null, postId: "3", verdict: "Repurchased" }],
      [{ productId: "a", answerId: "x", verdict: "On the fence" }],
      counted,
    );
    expect(counts.get("a")).toBe(2);
  });
});

describe("people in Tea search", () => {
  it("matches word starts, needs 3 characters, skips people with no looks", async () => {
    const { peopleForSearch } = await import("@/lib/lookPage");
    const people = [{ name: "Sabrina Carpenter", looks: 2 }, { name: "Sabrina Claudio", looks: 5 }, { name: "Zendaya", looks: 0 }];
    expect(peopleForSearch("sabrina", people).map((p) => p.name)).toEqual(["Sabrina Claudio", "Sabrina Carpenter"]);
    expect(peopleForSearch("sabrina carp", people).map((p) => p.name)).toEqual(["Sabrina Carpenter"]);
    expect(peopleForSearch("sa", people)).toEqual([]);
    expect(peopleForSearch("zendaya", people)).toEqual([]);
  });
});

describe("cutting a page name", () => {
  it("never leaves half an emoji", async () => {
    const { cutWhole } = await import("@/lib/lookPage");
    const cut = cutWhole("a".repeat(119) + "😀x", 120);
    expect(Array.from(cut)).toHaveLength(120);
    expect(cut.endsWith("😀")).toBe(true);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cut)).toBe(false);
    expect(cutWhole("short ", 120)).toBe("short ");
  });
});

describe("a cut page name is still a valid page name", () => {
  it("accepts 119 letters plus one emoji (120 whole characters)", async () => {
    const { cutWhole } = await import("@/lib/lookPage");
    const { canCreatePageName } = await import("@/lib/postPages");
    for (const n of [118, 119, 120]) expect(canCreatePageName(cutWhole("a".repeat(n) + "😀tail", 120))).toBe(true);
    expect(canCreatePageName("a".repeat(121))).toBe(false);
  });
});
