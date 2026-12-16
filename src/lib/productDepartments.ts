// Product departments (2026-12-16): one mapping from products.category to the department structure large beauty
// retailers use. Used for logic (classifyPost) and, later, for display. No catalog value is renamed.
// A new products.category must be added here; an unmapped one falls back to "Other" and never to Makeup.
import { LOOK_SLOTS, type LookSlotKey } from "./lookSlots";

export const DEPARTMENTS = ["Makeup", "Skincare", "Bath & Body", "Fragrance", "Hair", "Tools & Brushes", "Other"] as const;
export type Department = (typeof DEPARTMENTS)[number];

/** Every products.category value the catalog holds today. */
export const KNOWN_PRODUCT_CATEGORIES = [
  "Base Makeup", "Body", "Cheek & Contour", "Device", "Eye Makeup", "Fragrance", "Goods", "Lip", "Skincare", "Suncare",
] as const;

const CATEGORY_DEPARTMENT: Readonly<Record<string, Department>> = {
  Lip: "Makeup",
  "Base Makeup": "Makeup",
  "Cheek & Contour": "Makeup",
  "Eye Makeup": "Makeup",
  Nails: "Makeup",
  Skincare: "Skincare",
  Suncare: "Skincare",
  Body: "Bath & Body",
  Fragrance: "Fragrance",
  Hair: "Hair",
  Device: "Tools & Brushes",
};

/** Goods are tools only in the subcategories the Tools slot lists (brushes, sponges, tools); all other Goods are not beauty products. */
export const GOODS_TOOL_SUBCATEGORIES: readonly string[] =
  LOOK_SLOTS.find((slot) => slot.key === "tools")?.categories.find((entry) => entry.category === "Goods")?.subcategories ?? [];

/** The department of a catalog product. Pure. */
export function departmentOf(category: string | null | undefined, subcategory?: string | null): Department {
  if (!category) return "Other";
  if (category === "Goods") return subcategory && GOODS_TOOL_SUBCATEGORIES.includes(subcategory) ? "Tools & Brushes" : "Other";
  return CATEGORY_DEPARTMENT[category] ?? "Other";
}

const SLOT_DEPARTMENT: Readonly<Record<LookSlotKey, Department>> = {
  skin_prep: "Skincare",
  base: "Makeup",
  cheeks: "Makeup",
  eyes: "Makeup",
  brows: "Makeup",
  lips: "Makeup",
  setting: "Makeup",
  tools: "Tools & Brushes",
  other: "Other",
};

/** The department of a typed product (not in the catalog), from the slot the poster put it under. Pure. */
export function departmentOfTyped(slot: string | null | undefined): Department {
  return (slot && (SLOT_DEPARTMENT as Record<string, Department>)[slot]) || "Other";
}
