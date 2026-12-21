// The Tea page grid, its chips and text tiles (stage 6, 2026-12-18). Pure.
// Chips are Makeup / Skincare / Spill. Makeup or Skincare comes from the products in the post (any Makeup product makes it
// Makeup, as a mixed post is a look); Spill is the conversation posts (question and spill). A post with neither products
// nor a conversation kind (a tip with no products, say) only shows with no chip selected.
// A post without a picture is a text tile with one of five labels; a picture tile has no label, except Question.
import { departmentOf, departmentOfTyped } from "./productDepartments";

export const GRID_CHIPS = ["Makeup", "Skincare", "Spill"] as const;
export type GridChip = (typeof GRID_CHIPS)[number];
export type TileLabel = "Question" | "Review" | "Routine" | "Tip" | "Spill";

export type GridItem = { category?: string | null; subcategory?: string | null; slot?: string | null; productId?: string | null };

export function chipOf(kind: string | null | undefined, items: readonly GridItem[]): GridChip | null {
  const departments = items.map((item) => (item.productId || item.category ? departmentOf(item.category, item.subcategory) : departmentOfTyped(item.slot)));
  if (departments.includes("Makeup")) return "Makeup";
  if (departments.includes("Skincare")) return "Skincare";
  if (kind === "D1" || kind === "D2") return "Spill";
  return null;
}

/** The label a tile shows: always Question on a question; otherwise only on a tile without a picture, and only when
 *  one of the five fits. Someone else's link (quote) is a Tip when it joined a tip page, nothing when it joined a look
 *  page, a Review when it has no page (a review link). Looks (B1, B3, A2) carry no label: none of the five fits. */
export function tileLabel(kind: string | null | undefined, hasPicture: boolean, pageKind?: string | null): TileLabel | null {
  if (kind === "D1") return "Question";
  if (hasPicture) return null;
  if (kind === "D2") return "Spill";
  if (kind === "C4") return "Routine";
  if (kind === "C5" || kind === "C5T") return "Tip";
  if (kind === "C1" || kind === "C2" || kind === "C3") return "Review";
  if (kind === "quote") return pageKind === "tip" ? "Tip" : pageKind === "look" ? null : "Review";
  return null;
}

/** The words on a text tile: the title, else the start of the post's own text. Never invented. */
export function tileText(title: string | null | undefined, body: string | null | undefined, max = 90): string {
  const clean = (title ?? "").trim() || (body ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** "from X" on a text tile for an X or Threads link, which is never embedded. */
export function tileSource(platform: string | null | undefined): string | null {
  if (platform === "x") return "from X";
  if (platform === "threads") return "from Threads";
  return null;
}

export type SearchablePost = {
  title?: string | null; body?: string | null; hashtags?: readonly string[] | null; username?: string | null;
  pageName?: string | null; products?: readonly { name?: string | null; brand?: string | null }[];
};

/** Every word typed must appear somewhere in the post (title, text, hashtags, author, page, products). Case-insensitive. */
export function matchesSearch(post: SearchablePost, query: string): boolean {
  const words = query.toLowerCase().replace(/#/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [
    post.title, post.body, post.username, post.pageName, ...(post.hashtags ?? []),
    ...(post.products ?? []).flatMap((product) => [product.name, product.brand]),
  ].filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => hay.includes(word));
}
