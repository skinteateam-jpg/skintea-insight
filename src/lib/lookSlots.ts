// Look Tea product slots, catalog family grouping, hashtags and posting requirements (2026-12-13).
// The slot -> category mapping uses only category / subcategory values that exist in public.products.
// "Brows" has no catalog category yet, so its mapping is empty and the picker says so instead of guessing.

export type LookSlotKey = "skin_prep" | "base" | "cheeks" | "eyes" | "brows" | "lips" | "setting" | "tools" | "other";

type SlotCategory = { category: string; subcategories?: readonly string[] };

export const LOOK_SLOTS: readonly { key: LookSlotKey; label: string; categories: readonly SlotCategory[] }[] = [
  { key: "skin_prep", label: "Skincare", categories: [{ category: "Skincare" }, { category: "Suncare" }] },
  { key: "base", label: "Base", categories: [{ category: "Base Makeup", subcategories: ["Primer", "Foundation", "Concealer"] }] },
  { key: "cheeks", label: "Cheeks", categories: [{ category: "Cheek & Contour" }] },
  { key: "eyes", label: "Eyes", categories: [{ category: "Eye Makeup" }] },
  { key: "brows", label: "Brows", categories: [] },
  { key: "lips", label: "Lips", categories: [{ category: "Lip" }] },
  { key: "setting", label: "Setting", categories: [{ category: "Base Makeup", subcategories: ["Setting Powder", "Setting Spray"] }] },
  { key: "tools", label: "Tools", categories: [{ category: "Goods", subcategories: ["Brush", "Sponge", "Makeup Tool", "Spatula", "Skincare Tool"] }, { category: "Device" }] },
  { key: "other", label: "Other", categories: [{ category: "Body" }, { category: "Fragrance" }] },
];

/** Picker eligibility only; never changes existing catalog, post or shelf rows. Unknown goods stay out. */
export function isLookCatalogProduct(category: string | null | undefined, subcategory: string | null | undefined): boolean {
  return category === "Hair" || LOOK_SLOTS.some((slot) => slotMatchesProduct(slot.key, category, subcategory));
}

/** Free-text beauty picks remain supported; catalog picks must pass the same rule in every reuse list. */
export function filterLookPicks<T extends { product: { category?: string | null; subcategory?: string | null } | null }>(picks: T[]): T[] {
  return picks.filter((pick) => !pick.product || isLookCatalogProduct(pick.product.category, pick.product.subcategory));
}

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

export type CatalogRow = {
  id: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  shade_name: string | null;
  size_variant: string | null;
  product_family_name: string | null;
  /** Other names the product goes by; read only for search. */
  aliases?: string[] | null;
  category?: string | null;
  subcategory?: string | null;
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
    family.variants = collapseSizeDuplicates(family.variants);
    family.variants.sort((a, b) => variantLabel(a).localeCompare(variantLabel(b), undefined, { numeric: true }));
    family.image = family.variants.find((variant) => !!variant.image_url)?.image_url ?? null;
    family.allShades = family.variants.every((variant) => !!variant.shade_name?.trim());
  }
  return { families: families.slice(0, limit), total: families.length };
}

/**
 * One family's rows with size duplicates of the same shade collapsed to one row (2026-12-13). The catalog lists each
 * size of a shade as its own product ("8.25 - Tan, Cool Pink" in 18 mL and 30 mL); the picker offers the shade once.
 * The row kept is the one in the family's most common size (ties: the size label that sorts first), then the lowest id,
 * so the choice is the same every time. Rows without a shade name are sizes or options of their own and are all kept.
 * Reads only; catalog data is never changed. Pure.
 */
export function collapseSizeDuplicates(rows: CatalogRow[]): CatalogRow[] {
  const sizeOf = (row: CatalogRow) => (row.size_variant ?? "").trim().toLowerCase();
  const shadeOf = (row: CatalogRow) => (row.shade_name ?? "").trim().toLowerCase();
  const sizeCounts = new Map<string, number>();
  for (const row of rows) if (shadeOf(row)) sizeCounts.set(sizeOf(row), (sizeCounts.get(sizeOf(row)) ?? 0) + 1);
  const sizeRank = new Map<string, number>(
    [...sizeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([size], index) => [size, index]),
  );
  const better = (a: CatalogRow, b: CatalogRow) => {
    const rank = (sizeRank.get(sizeOf(a)) ?? 0) - (sizeRank.get(sizeOf(b)) ?? 0);
    return rank !== 0 ? rank < 0 : a.id < b.id;
  };
  const kept: CatalogRow[] = [];
  const byShade = new Map<string, number>();
  for (const row of rows) {
    const shade = shadeOf(row);
    if (!shade) { kept.push(row); continue; }
    const at = byShade.get(shade);
    const current = at === undefined ? undefined : kept[at];
    if (at === undefined || !current) { byShade.set(shade, kept.length); kept.push(row); }
    else if (better(row, current)) kept[at] = row;
  }
  return kept;
}

/** The slot a catalog product lands in on its own: the first slot whose categories hold it, else "Other". Pure. */
export function slotForProduct(category: string | null | undefined, subcategory: string | null | undefined): LookSlotKey {
  return LOOK_SLOTS.find((slot) => slotMatchesProduct(slot.key, category, subcategory))?.key ?? "other";
}

/** Reusing a legacy Primer pick follows the current catalog mapping, without changing its old post. */
export function slotForLookPick(category: string | null | undefined, subcategory: string | null | undefined, stored: string | null | undefined): LookSlotKey {
  const mapped = slotForProduct(category, subcategory);
  return isLookSlot(stored) && !(stored === "skin_prep" && mapped === "base") ? stored : mapped;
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

/** Skincare subcategory order; unrecognised steps retain their incoming (added) order. */
export const SKINCARE_STEP_ORDER = ["Makeup Remover", "Cleanser", "Exfoliator", "Toner", "Mist", "Essence", "Serum", "Spot Treatment", "Eye Care", "Mask", "Face Oil", "Moisturizer", "Face Sunscreen"] as const;
const skincareRank = (subcategory: string | null | undefined) => {
  const index = SKINCARE_STEP_ORDER.findIndex((step) => step === subcategory);
  return index < 0 ? SKINCARE_STEP_ORDER.length : index;
};
type SlottedProduct = { slot: string | null; product?: { subcategory?: string | null } | null; products?: { subcategory?: string | null } | null };
const itemSubcategory = (item: SlottedProduct) => item.product?.subcategory ?? item.products?.subcategory;
export function sortSkincareSteps<T>(items: T[], subcategoryOf: (item: T) => string | null | undefined): T[] {
  return items.map((item, index) => ({ item, index })).sort((a, b) => skincareRank(subcategoryOf(a.item)) - skincareRank(subcategoryOf(b.item)) || a.index - b.index).map(({ item }) => item);
}

/** Items in slot order (Skincare first), keeping the order they were added inside a slot. Pure. */
export function orderBySlot<T extends SlottedProduct>(items: T[]): T[] {
  const rank = (item: T) => SLOT_ORDER.get(item.slot ?? "") ?? LOOK_SLOTS.length;
  return items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || (a.item.slot === "skin_prep" && b.item.slot === "skin_prep" ? skincareRank(itemSubcategory(a.item)) - skincareRank(itemSubcategory(b.item)) : 0) || a.index - b.index).map((entry) => entry.item);
}

/** Items grouped by slot for display. Items without a slot (older posts) come last under a null label. Pure. */
export function groupItemsBySlot<T extends SlottedProduct>(items: T[]): { key: string; label: string | null; items: T[] }[] {
  const groups: { key: string; label: string | null; items: T[] }[] = [];
  for (const slot of LOOK_SLOTS) {
    const raw = items.filter((item) => item.slot === slot.key);
    const inSlot = slot.key === "skin_prep" ? sortSkincareSteps(raw, itemSubcategory) : raw;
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
  /** What is wrong with the post's link (postLink.ts linkProblem), or null. */
  linkProblem?: string | null;
  /** Someone else's link: ratings are optional. Own posts need a rating on every product. */
  ratingsOptional?: boolean;
}): string | null {
  if (input.uploading) return "Wait for your photo to finish uploading";
  if (!input.title.trim()) return "Add a title";
  if (input.linkProblem) return input.linkProblem;
  // Products and photos are both optional (2026-12-16).
  if (input.ratingsOptional) return null;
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
  category: string | null;
  subcategory: string | null;
};

/** One product in the Look Tea composer. */
export type LookDraftItem = {
  id: string;
  slot: LookSlotKey;
  product: LookProduct | null;
  freeName: string | null;
  shade: string;
  verdict: string | null;
  howLong: import("./lookVerdicts").LookHowLong | null;
  isPr: boolean;
  pinX: number | null;
  pinY: number | null;
  /** Which photo (0-based) the number pin sits on. */
  pinPhoto: number;
  /** "Similar to": the draft id of another item on this post, or null (postRoutine.ts). */
  similarTo?: string | null;
  /** "In this order" times; only read while the item is in the post's routine (postRoutine.ts). */
  routineAm?: boolean;
  routinePm?: boolean;
  /** "Instead of" on a recreation (B3): the catalog product of the original look this one replaces (postInsteadOf.ts). */
  insteadOf?: { id: string; name: string } | null;
};

export function draftItemName(item: Pick<LookDraftItem, "product" | "freeName">): string {
  return item.product ? (item.product.familyName?.trim() || item.product.name) : (item.freeName ?? "");
}

/**
 * What makes two picks the same product in a look: the same brand, family and shade whatever the size, the same
 * catalog row when there is no shade, or the same typed name and shade for a product that is not in the catalog. Pure.
 */
export function lookPickKey(item: Pick<LookDraftItem, "product" | "freeName" | "shade">): string {
  const shade = item.shade.trim().toLowerCase();
  if (!item.product) return `n:${(item.freeName ?? "").trim().toLowerCase()}|${shade}`;
  if (!shade) return `p:${item.product.id}`;
  const family = (item.product.familyName ?? "").trim() || item.product.name.trim();
  return `c:${item.product.brand.trim().toLowerCase()}|${family.toLowerCase()}|${shade}`;
}

/** What still stops the "How was each one?" step from finishing; null when every picked product is rated. Pure. */
export function lookRatingMissing(items: { name: string; verdict: string | null }[], ratingsOptional = false): string | null {
  if (items.length === 0) return "Pick at least one product";
  if (ratingsOptional) return null;
  const noVerdict = items.find((item) => !item.verdict);
  return noVerdict ? `Pick a verdict for ${noVerdict.name}` : null;
}

/** The makeup steps the form reminds the poster about; Tools and Other are never asked for. */
const REMINDER_SLOTS: readonly LookSlotKey[] = ["skin_prep", "base", "cheeks", "eyes", "brows", "lips", "setting"];

/**
 * The "All" list of the Add products step in makeup order (2026-12-13): every slot, in LOOK_SLOTS order, holding the
 * poster's last-look products first and then their shelf products, each product once across the whole list (the
 * last-look copy wins, so it keeps the slot it was posted under). Products picked from search or browse that are in
 * neither list follow under their step, so everything picked shows in makeup order. Slots with nothing stay, empty. Pure.
 */
export function groupPicksByStep<T extends SlottedProduct & { key: string; slot: LookSlotKey }>(lastUsed: T[], shelf: T[], picked: T[] = []): { key: LookSlotKey; label: string; picks: T[] }[] {
  const seen = new Set<string>();
  const unique = [...lastUsed, ...shelf, ...picked].filter((pick) => (seen.has(pick.key) ? false : (seen.add(pick.key), true)));
  return LOOK_SLOTS.map((slot) => ({ key: slot.key, label: slot.label, picks: slot.key === "skin_prep" ? sortSkincareSteps(unique.filter((pick) => pick.slot === slot.key), itemSubcategory) : unique.filter((pick) => pick.slot === slot.key) }));
}

/** The makeup steps (Skincare to Setting) that have no product yet, in makeup order. Never a posting requirement. Pure. */
export function emptyLookSteps(items: { slot: string | null }[]): { key: LookSlotKey; label: string }[] {
  const used = new Set(items.map((item) => item.slot));
  return LOOK_SLOTS.filter((slot) => REMINDER_SLOTS.includes(slot.key) && !used.has(slot.key)).map((slot) => ({ key: slot.key, label: slot.label }));
}

/**
 * The brands of a makeup step for browsing without typing: most products first (a product with many shades or sizes
 * counts once), then by name. Rows without a brand are left out; search still finds them. Pure.
 */
export function brandsByProductCount(rows: CatalogRow[]): { brand: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const family of groupProductFamilies(rows, Number.POSITIVE_INFINITY).families) {
    if (family.brand) counts.set(family.brand, (counts.get(family.brand) ?? 0) + 1);
  }
  return [...counts.entries()].map(([brand, count]) => ({ brand, count })).sort((x, y) => y.count - x.count || x.brand.localeCompare(y.brand));
}

/** Single-product posts never get the optional reminder. */
export function lookReminderSteps(items: { slot: string | null }[]): { key: LookSlotKey; label: string }[] {
  return items.length < 2 ? [] : emptyLookSteps(items);
}
