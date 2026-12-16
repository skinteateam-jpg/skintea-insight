import { describe, expect, it } from "vitest";
import {
  captionFirstLine, collapseSizeDuplicates, familyCountLabel, lookPickKey, lookRatingMissing, slotForProduct, groupItemsBySlot, groupProductFamilies, lookMissingRequirement,
  filterLookPicks, isLookCatalogProduct, orderBySlot, slotFilter, slotMatchesProduct, withHashtag, type CatalogRow,
} from "@/lib/lookSlots";

const row = (id: string, name: string, family: string | null, shade: string | null, brand = "Rhode"): CatalogRow => ({
  id, name, brand, image_url: null, shade_name: shade, size_variant: null, product_family_name: family,
});

describe("look slots", () => {
  it.each(["Apparel", "Bag", "Accessory", "Hair Accessory"])("excludes Goods / %s from picking and Other", (subcategory) => {
    expect(isLookCatalogProduct("Goods", subcategory)).toBe(false);
    expect(slotMatchesProduct("other", "Goods", subcategory)).toBe(false);
  });

  it.each([
    ["Base Makeup", "Foundation"], ["Cheek & Contour", "Blush"], ["Eye Makeup", "Mascara"],
    ["Lip", "Lip Tint"], ["Skincare", "Serum"], ["Suncare", "Face Sunscreen"],
    ["Body", "Body Moisturizer"], ["Fragrance", "Perfume"], ["Hair", "Shampoo"],
    ["Device", "Facial Device"], ...["Brush", "Sponge", "Makeup Tool", "Spatula", "Skincare Tool"].map((subcategory) => ["Goods", subcategory]),
  ])("keeps beauty category %s / %s eligible", (category, subcategory) => {
    expect(isLookCatalogProduct(category, subcategory)).toBe(true);
  });

  it("keeps unknown catalog categories and unknown goods out", () => {
    expect(isLookCatalogProduct(null, null)).toBe(false);
    expect(isLookCatalogProduct("Merch", "Crewneck")).toBe(false);
    expect(isLookCatalogProduct("Goods", "Merch")).toBe(false);
  });

  it("filters catalog reuse picks without mutating existing entries or removing free-text picks", () => {
    const picks = [
      { product: { category: "Goods", subcategory: "Apparel" } },
      { product: { category: "Skincare", subcategory: "Serum" } },
      { product: null },
    ];
    expect(filterLookPicks(picks)).toEqual([picks[1], picks[2]]);
    expect(picks).toHaveLength(3);
    expect(picks[0]?.product?.subcategory).toBe("Apparel");
  });

  it("maps real catalog categories to slots", () => {
    expect(slotMatchesProduct("cheeks", "Cheek & Contour", "Blush")).toBe(true);
    expect(slotMatchesProduct("lips", "Lip", "Lip Tint")).toBe(true);
    expect(slotMatchesProduct("skin_prep", "Base Makeup", "Primer")).toBe(false);
    expect(slotMatchesProduct("base", "Base Makeup", "Primer")).toBe(true);
    expect(slotMatchesProduct("setting", "Base Makeup", "Setting Spray")).toBe(true);
    expect(slotMatchesProduct("tools", "Goods", "Bag")).toBe(false);
    expect(slotMatchesProduct("other", "Goods", "Bag")).toBe(false);
    expect(slotMatchesProduct("brows", "Eye Makeup", "Mascara")).toBe(false);
    expect(slotFilter("brows")).toBeNull();
    expect(slotFilter("cheeks")).toBe('category.eq."Cheek & Contour"');
  });

  it("groups a product with 13 shades into one row", () => {
    const rows = Array.from({ length: 13 }, (_, i) => row(`p${i}`, `Pocket Blush ${i}`, "Pocket Blush", `Shade ${i}`));
    rows.push(row("x", "Glazing Milk", null, null));
    const { families, total } = groupProductFamilies(rows);
    expect(total).toBe(2);
    expect(families[0]?.name).toBe("Pocket Blush");
    expect(families[0]?.variants).toHaveLength(13);
    expect(familyCountLabel(families[0]!)).toBe("13 shades");
    expect(families[1]?.name).toBe("Glazing Milk");
    expect(familyCountLabel(families[1]!)).toBeNull();
  });

  it("shows at most 50 families and reports the total", () => {
    const rows = Array.from({ length: 60 }, (_, i) => row(`p${i}`, `Product ${i}`, null, null));
    const { families, total } = groupProductFamilies(rows);
    expect(families).toHaveLength(50);
    expect(total).toBe(60);
  });

  it("orders and groups items by slot, older items without a slot last", () => {
    const items = [{ id: "a", slot: "lips" }, { id: "b", slot: null }, { id: "c", slot: "base" }, { id: "d", slot: "lips" }];
    expect(orderBySlot(items).map((i) => i.id)).toEqual(["c", "a", "d", "b"]);
    expect(groupItemsBySlot(items).map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Base", ["c"]], ["Lips", ["a", "d"]], [null, ["b"]],
    ]);
  });

  it("names the missing requirement", () => {
    const ok = { photoCount: 1, uploading: false, title: "Date night", items: [{ name: "Pocket Blush", verdict: "Repurchased" }] };
    expect(lookMissingRequirement(ok)).toBeNull();
    expect(lookMissingRequirement({ ...ok, photoCount: 0 })).toBeNull();
    expect(lookMissingRequirement({ ...ok, photoCount: 0, uploading: true })).toBe("Wait for your photo to finish uploading");
    expect(lookMissingRequirement({ ...ok, title: " " })).toBe("Add a title");
    // Products are optional since the shared post form (2026-12-16).
    expect(lookMissingRequirement({ ...ok, items: [] })).toBeNull();
    expect(lookMissingRequirement({ ...ok, items: [], photoCount: 0 })).toBeNull();
    expect(lookMissingRequirement({ ...ok, linkProblem: "This link isn't supported yet" })).toBe("This link isn't supported yet");
    expect(lookMissingRequirement({ ...ok, title: "", linkProblem: "This link isn't supported yet" })).toBe("Add a title");
    // Someone else's link: ratings are optional. Own posts still need every rating.
    expect(lookMissingRequirement({ ...ok, ratingsOptional: true, items: [{ name: "Pocket Blush", verdict: null }] })).toBeNull();
    expect(lookMissingRequirement({ ...ok, ratingsOptional: false, items: [{ name: "Pocket Blush", verdict: null }] })).toBe("Pick a verdict for Pocket Blush");
    expect(lookMissingRequirement({ ...ok, items: [{ name: "Pocket Blush", verdict: null }] })).toBe("Pick a verdict for Pocket Blush");
  });

  it("takes the caption's first line and de-duplicates hashtags case-insensitively", () => {
    expect(captionFirstLine("\n  First line \nSecond")).toBe("First line");
    expect(captionFirstLine("  ")).toBeNull();
    expect(withHashtag(["#Glazed"], "#glazed")).toEqual(["#Glazed"]);
    expect(withHashtag(["#Glazed"], " date night ")).toEqual(["#Glazed", "#datenight"]);
    expect(withHashtag([], "#")).toEqual([]);
  });

  it("offers a shade once when the catalog lists it in two sizes", () => {
    const sized = (id: string, shade: string, size: string | null): CatalogRow => ({
      id, name: `Luminous Silk (${shade})`, brand: "Armani Beauty", image_url: null, shade_name: shade, size_variant: size,
      product_family_name: "Luminous Silk",
    });
    const rows = [
      sized("b", "8.25 - Tan, Cool Pink", "0.6 oz. / 18 mL"),
      sized("a", "8.25 - Tan, Cool Pink", "1.0 oz. / 30 mL"),
      sized("c", "1 - Fair, Cool Peach", "1.0 oz. / 30 mL"),
      sized("d", "1 - Fair, Cool Peach", "0.6 oz. / 18 mL"),
      sized("e", "2 - Fair, Neutral", "1.0 oz. / 30 mL"),
      sized("f", "3 - Light", "1.0 oz. / 30 mL"),
    ];
    // 30 mL is the family's most common size, so it is the row kept wherever a shade has it.
    expect(collapseSizeDuplicates(rows).map((entry) => entry.id)).toEqual(["a", "c", "e", "f"]);
    expect(collapseSizeDuplicates([...rows].reverse()).map((entry) => entry.id).sort()).toEqual(["a", "c", "e", "f"]);
    const { families } = groupProductFamilies(rows);
    expect(familyCountLabel(families[0]!)).toBe("4 shades");
    // Sizes of a product without shades are real options and all stay.
    const noShade = [sized("x", "", "50 mL"), sized("y", "", "100 mL")].map((entry) => ({ ...entry, shade_name: null }));
    expect(collapseSizeDuplicates(noShade)).toHaveLength(2);
  });

  it("places a product in its slot from the catalog category, and anything else in Other", () => {
    expect(slotForProduct("Cheek & Contour", "Blush")).toBe("cheeks");
    expect(slotForProduct("Base Makeup", "Primer")).toBe("base");
    expect(slotForProduct("Base Makeup", "Foundation")).toBe("base");
    expect(slotForProduct("Base Makeup", "Setting Powder")).toBe("setting");
    expect(slotForProduct("Hair", null)).toBe("other");
    expect(slotForProduct(null, null)).toBe("other");
  });

  it("treats two sizes of one shade as the same pick, and two shades as different picks", () => {
    const product = (id: string, shade: string | null) => ({
      id, name: "Luminous Silk", brand: "Armani Beauty", image: null, shadeName: shade, familyName: "Luminous Silk", category: null, subcategory: null,
    });
    const key = (id: string, shade: string) => lookPickKey({ product: product(id, shade), freeName: null, shade });
    expect(key("a", "8.25 - Tan")).toBe(key("b", "8.25 - tan "));
    expect(key("a", "8.25 - Tan")).not.toBe(key("a", "9 - Tan"));
    expect(lookPickKey({ product: product("a", null), freeName: null, shade: "" })).not.toBe(lookPickKey({ product: product("b", null), freeName: null, shade: "" }));
    expect(lookPickKey({ product: null, freeName: "Brow Gel", shade: "" })).toBe(lookPickKey({ product: null, freeName: " brow gel", shade: "" }));
  });

  it("names the product that still needs a verdict before the rating step can finish", () => {
    expect(lookRatingMissing([])).toBe("Pick at least one product");
    expect(lookRatingMissing([{ name: "Pocket Blush", verdict: "Repurchased" }, { name: "Lip Tint", verdict: null }])).toBe("Pick a verdict for Lip Tint");
    expect(lookRatingMissing([{ name: "Pocket Blush", verdict: "Repurchased" }])).toBeNull();
    expect(lookRatingMissing([{ name: "Lip Tint", verdict: null }], true)).toBeNull();
    expect(lookRatingMissing([], true)).toBe("Pick at least one product");
  });
});

import { emptyLookSteps, groupPicksByStep, type LookSlotKey } from "@/lib/lookSlots";

describe("Add products in makeup order", () => {
  it("lists every step in makeup order with last-look products before shelf products, each product once", () => {
    type Pick = { key: string; slot: LookSlotKey };
    const last: Pick[] = [{ key: "lip-a", slot: "lips" }, { key: "blush", slot: "cheeks" }];
    const shelf: Pick[] = [{ key: "lip-b", slot: "lips" }, { key: "blush", slot: "other" }, { key: "serum", slot: "skin_prep" }];
    const steps = groupPicksByStep(last, shelf);
    expect(steps.map((step) => step.label)).toEqual(["Skincare", "Base", "Cheeks", "Eyes", "Brows", "Lips", "Setting", "Tools", "Other"]);
    expect(steps.find((step) => step.key === "lips")?.picks.map((pick) => pick.key)).toEqual(["lip-a", "lip-b"]);
    expect(steps.find((step) => step.key === "cheeks")?.picks.map((pick) => pick.key)).toEqual(["blush"]);
    expect(steps.find((step) => step.key === "other")?.picks).toEqual([]);
    expect(steps.find((step) => step.key === "base")?.picks).toEqual([]);
  });

  it("reminds only about empty steps from Skincare to Setting, never Tools or Other", () => {
    const steps = emptyLookSteps([{ slot: "skin_prep" }, { slot: "base" }, { slot: "cheeks" }, { slot: "lips" }]);
    expect(steps.map((step) => step.label)).toEqual(["Eyes", "Brows", "Setting"]);
    const all = ["skin_prep", "base", "cheeks", "eyes", "brows", "lips", "setting"].map((slot) => ({ slot }));
    expect(emptyLookSteps(all)).toEqual([]);
    expect(emptyLookSteps([]).map((step) => step.key)).not.toContain("tools");
  });
});

import { brandsByProductCount, type CatalogRow as BrowseRow } from "@/lib/lookSlots";

describe("Add products: browse and picked items", () => {
  it("orders a step's brands by how many products they have, shades and sizes counted once", () => {
    const row = (id: string, brand: string, family: string, shade: string | null): BrowseRow =>
      ({ id, name: `${family} ${shade ?? ""}`, brand, image_url: null, shade_name: shade, size_variant: null, product_family_name: family });
    const brands = brandsByProductCount([
      row("1", "Armani", "Luminous Silk", "1"), row("2", "Armani", "Luminous Silk", "2"), row("3", "Armani", "Luminous Silk", "3"),
      row("4", "Rhode", "Pocket Blush", "Juice Box"), row("5", "Rhode", "Pocket Bronze", "Plunge"),
      row("6", "Anua", "Cushion", "21"), row("7", "Anua", "Tint", "A"),
    ]);
    expect(brands).toEqual([{ brand: "Anua", count: 2 }, { brand: "Rhode", count: 2 }, { brand: "Armani", count: 1 }]);
  });

  it("shows products picked from search under their step, after last-look and shelf products", () => {
    type Pick = { key: string; slot: LookSlotKey };
    const steps = groupPicksByStep<Pick>([{ key: "lip-a", slot: "lips" }], [{ key: "lip-b", slot: "lips" }], [{ key: "lip-b", slot: "lips" }, { key: "lip-c", slot: "lips" }, { key: "powder", slot: "setting" }]);
    expect(steps.find((step) => step.key === "lips")?.picks.map((pick) => pick.key)).toEqual(["lip-a", "lip-b", "lip-c"]);
    expect(steps.find((step) => step.key === "setting")?.picks.map((pick) => pick.key)).toEqual(["powder"]);
  });
});

import { SKINCARE_STEP_ORDER, sortSkincareSteps, lookReminderSteps } from "@/lib/lookSlots";
describe("Skincare step order", () => {
  const known = [...SKINCARE_STEP_ORDER].reverse().map((subcategory) => ({ id: subcategory, slot: "skin_prep" as const, product: { subcategory } }));
  const unknown = [{ id: "unknown", slot: "skin_prep" as const, product: { subcategory: "Body Sunscreen" } }, { id: "null", slot: "skin_prep" as const, product: { subcategory: null } }, { id: "typed", slot: "skin_prep" as const, product: null }];
  const items = [unknown[0]!, ...known, unknown[1]!, unknown[2]!];
  const expected = [...SKINCARE_STEP_ORDER, "unknown", "null", "typed"];
  it("sorts all 13 steps and keeps unknown/null/typed items last in incoming order", () => {
    expect(sortSkincareSteps(items, (item) => item.product?.subcategory).map((item) => item.id)).toEqual(expected);
    expect(items[0]?.id).toBe("unknown");
  });
  it("applies only to Skincare in rating, All and card/detail lists", () => {
    const base = [{ id: "base1", slot: "base" as const, product: { subcategory: "Serum" } }, { id: "base2", slot: "base" as const, product: { subcategory: "Cleanser" } }];
    expect(orderBySlot([...base, ...items]).map((item) => item.id)).toEqual([...expected, "base1", "base2"]);
    expect(groupItemsBySlot(items)[0]?.items.map((item) => item.id)).toEqual(expected);
    expect(groupPicksByStep(items.map((item) => ({ ...item, key: item.id })), [])[0]?.picks.map((item) => item.id)).toEqual(expected);
  });
});
describe("optional reminder threshold", () => {
  it("never reminds for zero or one product", () => {
    expect(lookReminderSteps([])).toEqual([]);
    expect(lookReminderSteps([{ slot: "lips" }])).toEqual([]);
  });
  it("reminds for 2 or more, omitting filled, Tools and Other steps", () => {
    const result = lookReminderSteps([{ slot: "base" }, { slot: "lips" }]);
    expect(result.map((step) => step.key)).toEqual(["skin_prep", "cheeks", "eyes", "brows", "setting"]);
    expect(lookReminderSteps(["skin_prep", "base", "cheeks", "eyes", "brows", "lips", "setting"].map((slot) => ({ slot })))).toEqual([]);
  });
});

import { slotForLookPick } from "@/lib/lookSlots";
it("moves legacy primer reuse picks to Base without moving other stored slots", () => {
  expect(slotForLookPick("Base Makeup", "Primer", "skin_prep")).toBe("base");
  expect(slotForLookPick("Skincare", "Toner", "skin_prep")).toBe("skin_prep");
  expect(slotForLookPick(null, null, "brows")).toBe("brows");
});
