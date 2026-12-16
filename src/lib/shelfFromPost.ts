// My Shelf rows created from a user's own Look Tea post (2026-12-13).
// Rules (owner decision): verdict "Wouldn't repurchase" goes to "Tried, not for me" (status 'tossed'), every other
// verdict (including "Just got it") to "Using" (status null); a row the user already has for the same product (or the same typed name when the
// product is not in the catalog) AND the same shade is skipped; a different shade is a separate row; is_top_pick is
// never set here. Nothing is invented: a catalog product whose name cannot be read is skipped, not guessed.
import { supabase } from "@/integrations/supabase/client";

export type LookShelfSource = {
  productId: string | null;
  freeName: string | null;
  shade: string | null;
  verdict: string;
  isPr: boolean;
};

export type ExistingShelfRow = { product_id: string | null; product_name: string; shade: string | null };

export type PlannedShelfRow = {
  productId: string | null;
  freeName: string | null;
  shade: string | null;
  status: "tossed" | null;
  isPr: boolean;
};

const norm = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

export function shelfStatusForVerdict(verdict: string): "tossed" | null {
  return verdict === "Wouldn't repurchase" ? "tossed" : null;
}

export function shelfSectionOf(status: string | null | undefined): "using" | "tried" {
  return status === "tossed" ? "tried" : "using";
}

function shelfKey(productId: string | null, name: string | null, shade: string | null): string {
  return `${productId ? `p:${productId}` : `n:${norm(name)}`}|${norm(shade)}`;
}

/**
 * Positions of a look's PR items that the author later bought themselves, given the author's shelf rows that are
 * marked PR and bought again. Same product (or typed name) and same shade, as the shelf itself matches. Pure.
 */
export function reboughtPositions(
  items: { position: number; product_id: string | null; free_name: string | null; shade: string | null; is_pr: boolean }[],
  reboughtShelfRows: { product_id: string | null; product_name: string | null; shade: string | null }[],
): Set<number> {
  const bought = new Set(reboughtShelfRows.map((row) => shelfKey(row.product_id, row.product_name, row.shade)));
  return new Set(
    items.filter((item) => item.is_pr && bought.has(shelfKey(item.product_id, item.free_name, item.shade))).map((item) => item.position),
  );
}

/** Only rated products go to the shelf: an unrated product on someone else's link was not said to be used. Pure. */
export function ratedShelfSources(items: (Omit<LookShelfSource, "verdict"> & { verdict: string | null })[]): LookShelfSource[] {
  return items.flatMap((item) => (item.verdict ? [{ ...item, verdict: item.verdict }] : []));
}

/** Which of a post's items become new shelf rows, given what is already on the shelf. Pure. */
export function planShelfRows(items: LookShelfSource[], existing: ExistingShelfRow[]): PlannedShelfRow[] {
  const seen = new Set(existing.map((row) => shelfKey(row.product_id, row.product_name, row.shade)));
  const planned: PlannedShelfRow[] = [];
  for (const item of items) {
    const freeName = item.productId ? null : (item.freeName ?? "").trim() || null;
    if (!item.productId && !freeName) continue;
    const shade = (item.shade ?? "").trim() || null;
    const key = shelfKey(item.productId, freeName, shade);
    if (seen.has(key)) continue;
    seen.add(key);
    planned.push({ productId: item.productId, freeName, shade, status: shelfStatusForVerdict(item.verdict), isPr: item.isPr });
  }
  return planned;
}

/** Adds the post's items to the poster's shelf. Returns the ids of the rows this call inserted (for Undo). */
export async function addLookItemsToShelf(args: {
  userId: string;
  postId: string;
  isPublic: boolean;
  items: LookShelfSource[];
}): Promise<string[]> {
  const { userId, postId, isPublic, items } = args;
  if (!items.length) return [];
  const existing = await supabase.from("shelf_items").select("product_id, product_name, shade").eq("user_id", userId);
  // Without the current shelf there is no way to tell a duplicate, so nothing is added.
  if (existing.error) { console.error("shelf read failed", existing.error); return []; }
  const planned = planShelfRows(items, existing.data ?? []);
  if (!planned.length) return [];

  const productIds = [...new Set(planned.map((row) => row.productId).filter((id): id is string => !!id))];
  const catalog = new Map<string, { name: string; brand: string | null; image_url: string | null; category: string | null }>();
  if (productIds.length) {
    const read = await supabase.from("products").select("id, name, brand, image_url, category").in("id", productIds);
    if (read.error) console.error("shelf catalog read failed", read.error);
    for (const product of read.data ?? []) catalog.set(product.id, product);
  }

  const inserted: string[] = [];
  // One row at a time: a row the database refuses must not block the others.
  for (const row of planned) {
    const product = row.productId ? catalog.get(row.productId) : undefined;
    const productName = row.productId ? product?.name : row.freeName;
    if (!productName) continue;
    const { data, error } = await supabase.from("shelf_items").insert({
      user_id: userId,
      product_id: row.productId,
      product_name: productName,
      brand: product?.brand ?? null,
      category: product?.category ?? "Other",
      image_url: product?.image_url ?? null,
      emoji: null,
      match: null,
      is_top_pick: false,
      is_public: isPublic,
      status: row.status,
      is_pr: row.isPr,
      shade: row.shade,
      source_post_id: postId,
    }).select("id").single();
    if (error) { console.error("shelf add failed", error); continue; }
    if (data?.id) inserted.push(data.id);
  }
  return inserted;
}

/** Undo: deletes only the rows the given post just inserted. */
export async function undoShelfAdds(userId: string, postId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const { error } = await supabase.from("shelf_items").delete().in("id", ids).eq("user_id", userId).eq("source_post_id", postId);
  if (error) console.error("shelf undo failed", error);
  return !error;
}
