import { describe, expect, it } from "vitest";
import {
  captionFirstLine, familyCountLabel, groupItemsBySlot, groupProductFamilies, lookMissingRequirement,
  orderBySlot, slotFilter, slotMatchesProduct, withHashtag, type CatalogRow,
} from "@/lib/lookSlots";

const row = (id: string, name: string, family: string | null, shade: string | null, brand = "Rhode"): CatalogRow => ({
  id, name, brand, image_url: null, shade_name: shade, size_variant: null, product_family_name: family,
});

describe("look slots", () => {
  it("maps real catalog categories to slots", () => {
    expect(slotMatchesProduct("cheeks", "Cheek & Contour", "Blush")).toBe(true);
    expect(slotMatchesProduct("lips", "Lip", "Lip Tint")).toBe(true);
    expect(slotMatchesProduct("skin_prep", "Base Makeup", "Primer")).toBe(true);
    expect(slotMatchesProduct("base", "Base Makeup", "Primer")).toBe(false);
    expect(slotMatchesProduct("setting", "Base Makeup", "Setting Spray")).toBe(true);
    expect(slotMatchesProduct("tools", "Goods", "Bag")).toBe(false);
    expect(slotMatchesProduct("other", "Goods", "Bag")).toBe(true);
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
    expect(lookMissingRequirement({ ...ok, photoCount: 0 })).toBe("Add a photo");
    expect(lookMissingRequirement({ ...ok, title: " " })).toBe("Add a title");
    expect(lookMissingRequirement({ ...ok, items: [] })).toBe("Add at least one product");
    expect(lookMissingRequirement({ ...ok, items: [{ name: "Pocket Blush", verdict: null }] })).toBe("Pick a verdict for Pocket Blush");
  });

  it("takes the caption's first line and de-duplicates hashtags case-insensitively", () => {
    expect(captionFirstLine("\n  First line \nSecond")).toBe("First line");
    expect(captionFirstLine("  ")).toBeNull();
    expect(withHashtag(["#Glazed"], "#glazed")).toEqual(["#Glazed"]);
    expect(withHashtag(["#Glazed"], " date night ")).toEqual(["#Glazed", "#datenight"]);
    expect(withHashtag([], "#")).toEqual([]);
  });
});
