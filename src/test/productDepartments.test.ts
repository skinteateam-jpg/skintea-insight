import { describe, expect, it } from "vitest";
import { LOOK_SLOTS } from "@/lib/lookSlots";
import { departmentOf, departmentOfTyped, GOODS_TOOL_SUBCATEGORIES, KNOWN_PRODUCT_CATEGORIES } from "@/lib/productDepartments";

describe("product departments", () => {
  it("lists the ten catalog categories", () => {
    expect([...KNOWN_PRODUCT_CATEGORIES].sort()).toEqual(
      ["Base Makeup", "Body", "Cheek & Contour", "Device", "Eye Makeup", "Fragrance", "Goods", "Lip", "Skincare", "Suncare"],
    );
  });

  it("gives every category the app knows about a department", () => {
    const fromSlots = LOOK_SLOTS.flatMap((slot) => slot.categories.map((entry) => entry.category));
    const known = new Set<string>([...KNOWN_PRODUCT_CATEGORIES, ...fromSlots, "Hair"]);
    for (const category of known) {
      if (category === "Goods") continue;
      expect(departmentOf(category), `${category} has no department in productDepartments.ts`).not.toBe("Other");
    }
    // Every (category, subcategory) pair a slot can pick has a department too.
    for (const slot of LOOK_SLOTS) for (const entry of slot.categories) for (const subcategory of entry.subcategories ?? []) {
      expect(departmentOf(entry.category, subcategory), `${entry.category} / ${subcategory}`).not.toBe("Other");
    }
  });

  it.each([
    ["Lip", "Makeup"], ["Base Makeup", "Makeup"], ["Cheek & Contour", "Makeup"], ["Eye Makeup", "Makeup"], ["Nails", "Makeup"],
    ["Skincare", "Skincare"], ["Suncare", "Skincare"], ["Body", "Bath & Body"], ["Fragrance", "Fragrance"], ["Hair", "Hair"],
    ["Device", "Tools & Brushes"],
  ])("maps %s to %s", (category, department) => {
    expect(departmentOf(category)).toBe(department);
  });

  it("treats Goods as tools only in its tool subcategories", () => {
    expect(GOODS_TOOL_SUBCATEGORIES).toEqual(["Brush", "Sponge", "Makeup Tool", "Spatula", "Skincare Tool"]);
    for (const subcategory of GOODS_TOOL_SUBCATEGORIES) expect(departmentOf("Goods", subcategory)).toBe("Tools & Brushes");
    for (const subcategory of ["Apparel", "Bag", "Accessory", "Hair Accessory", null]) expect(departmentOf("Goods", subcategory)).toBe("Other");
  });

  it("never turns an unknown or missing category into Makeup", () => {
    expect(departmentOf("Supplements")).toBe("Other");
    expect(departmentOf(null)).toBe("Other");
    expect(departmentOf("")).toBe("Other");
  });

  it("reads a typed product's department from its slot", () => {
    expect(departmentOfTyped("skin_prep")).toBe("Skincare");
    for (const slot of ["base", "cheeks", "eyes", "brows", "lips", "setting"]) expect(departmentOfTyped(slot)).toBe("Makeup");
    expect(departmentOfTyped("tools")).toBe("Tools & Brushes");
    expect(departmentOfTyped("other")).toBe("Other");
    expect(departmentOfTyped(null)).toBe("Other");
    for (const slot of LOOK_SLOTS) expect(departmentOfTyped(slot.key)).toBeDefined();
  });
});
