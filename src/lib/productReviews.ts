// Reviews and "People say similar" on a product page (stage 4, 2026-12-16). Pure.
//
// A review is product data, not a post type: every rated item of this product in any post is one review. "Just got
// it" is not an experience, so it is not a review here (isCountedVerdict). Order: the viewer's skin type first, then
// the longest use, then the newest. Similar pairs come from posts that marked one product "Similar to" another; the
// page counts posts and never says two products are the same.
import { LOOK_HOW_LONG } from "./lookVerdicts";
import { isCountedVerdict } from "./lookVerdicts";

export type ReviewRow = {
  postId: string;
  /** Stage 5: what makes a review unique when several come from one post (answers on one question). Defaults to postId. */
  key?: string;
  verdict: string | null;
  howLong: string | null;
  isPr: boolean;
  skinType: string | null;
  createdAt: string;
};

/** Longer use ranks higher; no answer ranks lowest. */
export function howLongRank(howLong: string | null | undefined): number {
  const index = (LOOK_HOW_LONG as readonly string[]).indexOf(howLong ?? "");
  return index < 0 ? -1 : index;
}

/** The reviews to show, in order. A post that rated the product twice counts once (its first rating). */
export function sortReviews<T extends ReviewRow>(rows: readonly T[], viewerSkinType: string | null): T[] {
  const seen = new Set<string>();
  const reviews = rows.filter((row) => {
    const key = row.key ?? row.postId;
    if (!isCountedVerdict(row.verdict) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const skin = (viewerSkinType ?? "").toLowerCase();
  const mine = (row: T) => (skin && (row.skinType ?? "").toLowerCase() === skin ? 1 : 0);
  return reviews.sort((a, b) =>
    mine(b) - mine(a) || howLongRank(b.howLong) - howLongRank(a.howLong) || b.createdAt.localeCompare(a.createdAt));
}

export type PairItem = { postId: string; position: number; productId: string | null; similarToPosition: number | null };
export type SimilarProduct = { productId: string; postIds: string[] };

/**
 * The products people marked similar to `productId`, in either direction, each with the posts that said so.
 * Most posts first. A post counts once per product pair.
 */
export function similarProducts(productId: string, items: readonly PairItem[]): SimilarProduct[] {
  const byPost = new Map<string, PairItem[]>();
  for (const item of items) (byPost.get(item.postId) ?? byPost.set(item.postId, []).get(item.postId)!).push(item);
  const found = new Map<string, Set<string>>();
  for (const [postId, postItems] of byPost) {
    const at = new Map(postItems.map((item) => [item.position, item]));
    for (const item of postItems) {
      if (item.similarToPosition == null) continue;
      const original = at.get(item.similarToPosition);
      if (!original || original.similarToPosition != null) continue;
      const a = item.productId, b = original.productId;
      if (!a || !b || a === b) continue;
      const other = a === productId ? b : b === productId ? a : null;
      if (!other) continue;
      (found.get(other) ?? found.set(other, new Set()).get(other)!).add(postId);
    }
  }
  return [...found].map(([id, posts]) => ({ productId: id, postIds: [...posts] }))
    .sort((x, y) => y.postIds.length - x.postIds.length || x.productId.localeCompare(y.productId));
}
