// Look Tea product slots, catalog family grouping, hashtags and posting requirements (2026-12-13).
// The slot -> category mapping uses only category / subcategory values that exist in public.products.
// "Brows" has no catalog category yet, so its mapping is empty and the picker says so instead of guessing.

export type LookSlotKey = "skin_prep" | "base" | "cheeks" | "eyes" | "brows" | "lips" | "setting" | "tools" | "other";

type SlotCategory = { category: string; subcategories?: readonly string[] };

export const LOOK_SLOTS: readonly { key: LookSlotKey; label: string; categories: readonly SlotCategory[] }[] = [
  { key: "skin_prep", label: "Skin prep", categories: [{ category: "Skincare" }, { category: "Suncare" }, { category: "Base Makeup", subcategories: ["Primer"] }] },
  { key: "base", label: "Base", categories: [{ category: "Base Makeup", subcategories: ["Foundation", "Concealer"] }] },
  { key: "cheeks", label: "Cheeks", categories: [{ category: "Cheek & Contour" }] },
  { key: "eyes", label: "Eyes", categories: [{ category: "Eye Makeup" }] },
  { key: "brows", label: "Brows", categories: [] },
  { key: "lips", label: "Lips", categories: [{ category: "Lip" }] },
  { key: "setting", label: "Setting", categories: [{ category: "Base Makeup", subcategories: ["Setting Powder", "Setting Spray"] }] },
  { key: "tools", label: "Tools", categories: [{ category: "Goods", subcategories: ["Brush", "Sponge", "Makeup Tool", "Spatula", "Skincare Tool"] }, { category: "Device" }] },
  { key: "other", label: "Other", categories: [{ category: "Body" }, { category: "Fragrance" }, { category: "Goods", subcategories: ["Accessory", "Apparel", "Bag", "Hair Accessory"] }] },
];

const SLOT_ORDER = new Map<string, number>(LOOK_SLOTS.map((slot, index) => [slot.key, index]));

export function isLookSlot(value: string | null | undefined): value is LookSlotKey {
  return !!value && SLOT_ORDER.has(value);
}

export function slotLabel(key: string | null | undefined): string | null {
  return LOOK_SLOTS.find((slot) => slot.key === key)?.label ?? null;
}

/** Whether a catalog product belongs in a slot. Pure. */
export function slotMatchesProduct(key: LookSlotKey, category: string | null | undefined, subcategory: string | null | undefined): boolean {
  const slot = LOOK_SLOTS.find((entry) => entry.key === key);
  if (!slot || !category) return false;
  return slot.categories.some((entry) =>
    entry.category === category && (!entry.subcategories || (!!subcategory && entry.subcategories.includes(subcategory))));
}

const quoted = (value: string) => `"${value.replace(/"/g, '\\"')}"`;

/** The slot as a PostgREST `or` filter over products.category / subcategory; null when the slot maps to nothing. */
export function slotFilter(key: LookSlotKey): string | null {
  const slot = LOOK_SLOTS.find((entry) => entry.key === key);
  if (!slot || slot.categories.length === 0) return null;
  return slot.categories.map((entry) => entry.subcategories?.length
    ? `and(category.eq.${quoted(entry.category)},subcategory.in.(${entry.subcategories.map(quoted).join(",")}))`
    : `category.eq.${quoted(entry.category)}`).join(",");
}

/** Search words safe to put in a PostgREST filter; at most 4. */
export function searchWords(term: string): string[] {
  return term.replace(/[,()"%*\\:]/g, " ").split(/\s+/).map((word) => word.trim()).filter(Boolean).slice(0, 4);
}

export type CatalogRow = {
  id: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  shade_name: string | null;
  size_variant: string | null;
  product_family_name: string | null;
};

export type ProductFamily = {
  key: string;
  name: string;
  brand: string;
  image: string | null;
  variants: CatalogRow[];
  /** True when every variant carries a shade name, so the count can honestly be called "shades". */
  allShades: boolean;
};

/** Catalog rows grouped into one entry per brand + family (the product name when there is no family). Pure. */
export function groupProductFamilies(rows: CatalogRow[], limit = 50): { families: ProductFamily[]; total: number } {
  const byKey = new Map<string, ProductFamily>();
  for (const row of rows) {
    const name = (row.product_family_name ?? "").trim() || row.name.trim();
    const brand = (row.brand ?? "").trim();
    const key = `${brand.toLowerCase()}|${name.toLowerCase()}`;
    const family = byKey.get(key);
    if (family) family.variants.push(row);
    else byKey.set(key, { key, name, brand, image: null, variants: [row], allShades: false });
  }
  const families = [...byKey.values()];
  for (const family of families) {
    family.variants.sort((a, b) => variantLabel(a).localeCompare(variantLabel(b)));
    family.image = family.variants.find((variant) => !!variant.image_url)?.image_url ?? null;
    family.allShades = family.variants.every((variant) => !!variant.shade_name?.trim());
  }
  return { families: families.slice(0, limit), total: families.length };
}

export function variantLabel(row: Pick<CatalogRow, "name" | "shade_name" | "size_variant">): string {
  return row.shade_name?.trim() || row.size_variant?.trim() || row.name;
}

/** "13 shades" for a family with several rows; null for a single product. */
export function familyCountLabel(family: Pick<ProductFamily, "variants" | "allShades">): string | null {
  const count = family.variants.length;
  if (count < 2) return null;
  return `${count} ${family.allShades ? "shades" : "options"}`;
}

/** Items in slot order (Skin prep first), keeping the order they were added inside a slot. Pure. */
export function orderBySlot<T extends { slot: string | null }>(items: T[]): T[] {
  const rank = (item: T) => SLOT_ORDER.get(item.slot ?? "") ?? LOOK_SLOTS.length;
  return items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map((entry) => entry.item);
}

/** Items grouped by slot for display. Items without a slot (older posts) come last under a null label. Pure. */
export function groupItemsBySlot<T extends { slot: string | null }>(items: T[]): { key: string; label: string | null; items: T[] }[] {
  const groups: { key: string; label: string | null; items: T[] }[] = [];
  for (const slot of LOOK_SLOTS) {
    const inSlot = items.filter((item) => item.slot === slot.key);
    if (inSlot.length) groups.push({ key: slot.key, label: slot.label, items: inSlot });
  }
  const rest = items.filter((item) => !isLookSlot(item.slot));
  if (rest.length) groups.push({ key: "none", label: null, items: rest });
  return groups;
}

/** What still stops a Look Tea from being posted, in the order the form asks for it; null when it can post. Pure. */
export function lookMissingRequirement(input: {
  photoCount: number;
  uploading: boolean;
  title: string;
  items: { name: string; verdict: string | null }[];
}): string | null {
  if (input.uploading) return "Wait for your photo to finish uploading";
  if (input.photoCount === 0) return "Add a photo";
  if (!input.title.trim()) return "Add a title";
  if (input.items.length === 0) return "Add at least one product";
  const noVerdict = input.items.find((item) => !item.verdict);
  if (noVerdict) return `Pick a verdict for ${noVerdict.name}`;
  return null;
}

/** The first non-empty line of a caption, for the feed card. Pure. */
export function captionFirstLine(body: string | null | undefined): string | null {
  for (const line of (body ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

/** A typed hashtag as stored ("#tag"): no leading #s, no spaces, at most 40 characters; null when nothing is left. */
export function normalizeHashtag(input: string): string | null {
  const tag = input.trim().replace(/^#+/, "").replace(/[\s,#]+/g, "").slice(0, 40);
  return tag ? `#${tag}` : null;
}

/** The list with the hashtag added, unless it is already there in any letter case. Pure. */
export function withHashtag(list: string[], input: string): string[] {
  const tag = normalizeHashtag(input);
  if (!tag) return list;
  const lower = tag.toLowerCase();
  if (list.some((existing) => (normalizeHashtag(existing) ?? "").toLowerCase() === lower)) return list;
  return [...list, tag];
}

/** A product picked into a look. */
export type LookProduct = {
  id: string;
  name: string;
  brand: string;
  image: string | null;
  shadeName: string | null;
  familyName: string | null;
};

/** One product in the Look Tea composer. */
export type LookDraftItem = {
  id: string;
  slot: LookSlotKey;
  product: LookProduct | null;
  freeName: string | null;
  shade: string;
  verdict: string | null;
  isPr: boolean;
  pinX: number | null;
  pinY: number | null;
  /** Which photo (0-based) the number pin sits on. */
  pinPhoto: number;
};

export function draftItemName(item: Pick<LookDraftItem, "product" | "freeName">): string {
  return item.product ? (item.product.familyName?.trim() || item.product.name) : (item.freeName ?? "");
}
