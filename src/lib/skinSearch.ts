// Skin type in search (2026-12-22). Pure functions: rows in, order and wording out. No supabase, no React.
// Numbers come only from real tagged rows whose skin_type is exactly one of the five types; null, acne,
// acne-prone, mature or anything else never counts and a skin type is never inferred. The 10 review floor and
// "mixed counts in the total" are the shared rules in opinionAggregate.ts.
import { aggregate, isOpinionRow, MIN_TAGGED, SKIN_TYPES } from "@/lib/opinionAggregate";
import { SKIN_TYPE_LABELS, type SkinTypeKey } from "@/lib/skinTypes";

/** The sort value in the URL for "<Type> skin reviews first". */
export const SKIN_SORT = "skin";

/** Cards per page on /browse, in the browser and in the server function. */
export const BROWSE_PAGE_SIZE = 24;

export type SkinStat = {
  /** Reviews from this skin type that recommend. */
  pos: number;
  /** All opinion reviews from this skin type (positive, negative and mixed). */
  total: number;
  /** Recommend share, only with MIN_TAGGED or more reviews; null below the floor. */
  pct: number | null;
};

export type SkinTagRow = { product_id: string | null; sentiment: string | null; skin_type: string | null };

/** A URL or stored value as one of the five skin types, or undefined. Exact match only: nothing is inferred. */
export function parseSkinParam(value: unknown): SkinTypeKey | undefined {
  if (typeof value !== "string") return undefined;
  const key = value.trim().toLowerCase();
  return (SKIN_TYPES as readonly string[]).includes(key) ? (key as SkinTypeKey) : undefined;
}

/** browse_products shows one card per product family; its numbers are family numbers. Same key here. */
export function familyKey(row: { id: string; product_family_name: string | null }): string {
  return row.product_family_name ?? row.id;
}

/**
 * Per family: what one skin type said. `familyOfProduct` maps every product (shade, size) to its family, so a
 * family's number counts the reviews of all its shades, as the card's overall number does.
 */
export function skinStatsByFamily(
  tags: readonly SkinTagRow[],
  skin: SkinTypeKey,
  familyOfProduct: ReadonlyMap<string, string>,
): Map<string, SkinStat> {
  const groups = new Map<string, SkinTagRow[]>();
  for (const tag of tags) {
    if (!isOpinionRow(tag)) continue;
    if (typeof tag.skin_type !== "string" || tag.skin_type.trim().toLowerCase() !== skin) continue;
    const family = tag.product_id ? familyOfProduct.get(tag.product_id) : undefined;
    if (!family) continue;
    const list = groups.get(family);
    if (list) list.push(tag);
    else groups.set(family, [tag]);
  }
  const stats = new Map<string, SkinStat>();
  for (const [family, rows] of groups) {
    const result = aggregate(rows);
    stats.set(family, { pos: result.pos, total: result.total, pct: result.total >= MIN_TAGGED ? result.recommendPct : null });
  }
  return stats;
}

/**
 * "<Type> skin reviews first". Input is the whole matching list in Popular order. Nothing is ever dropped.
 * (a) MIN_TAGGED or more reviews from that skin type: recommend % first, then number of reviews;
 * (b) 1 to 9 reviews: number of reviews, then popularity, never a percentage;
 * (c) no reviews: Popular order. Ties everywhere keep Popular order.
 */
export function rankForSkin<T extends { id: string; product_family_name: string | null }>(
  rowsInPopularOrder: readonly T[],
  stats: ReadonlyMap<string, SkinStat>,
): T[] {
  const tier = (stat: SkinStat | undefined) => (!stat || stat.total <= 0 ? 2 : stat.pct != null ? 0 : 1);
  return rowsInPopularOrder
    .map((row, index) => ({ row, index, stat: stats.get(familyKey(row)) }))
    .sort((a, b) => {
      const ta = tier(a.stat);
      const tb = tier(b.stat);
      if (ta !== tb) return ta - tb;
      if (ta === 0) {
        const byPct = (b.stat?.pct ?? 0) - (a.stat?.pct ?? 0);
        if (byPct !== 0) return byPct;
      }
      if (ta !== 2) {
        const byCount = (b.stat?.total ?? 0) - (a.stat?.total ?? 0);
        if (byCount !== 0) return byCount;
      }
      return a.index - b.index;
    })
    .map((entry) => entry.row);
}

/** One page of a list (page starts at 1). */
export function pageOf<T>(rows: readonly T[], page: number, pageSize: number): T[] {
  const start = (Math.max(1, page) - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

export type SkinCardLines = { primary: string; secondary: string | null; muted: boolean };

/** What a card says for the active skin type. A percentage appears only with MIN_TAGGED or more reviews. */
export function skinCardLines(skin: SkinTypeKey, stat: SkinStat | null | undefined): SkinCardLines {
  const total = stat?.total ?? 0;
  if (!stat || total <= 0) return { primary: `No ${skin} skin reviews yet`, secondary: null, muted: true };
  if (total >= MIN_TAGGED && stat.pct != null) {
    const label = `${skin.charAt(0).toUpperCase()}${skin.slice(1)}`;
    return { primary: `${label}: ${Math.round(stat.pct)}% recommend`, secondary: `${total} ${skin} skin reviews`, muted: false };
  }
  return {
    primary: total === 1
      ? `${stat.pos} of 1 ${skin} skin review recommends`
      : `${stat.pos} of ${total} ${skin} skin reviews recommend`,
    secondary: null,
    muted: false,
  };
}

export function skinSortLabel(skin: SkinTypeKey): string {
  return `${SKIN_TYPE_LABELS[skin]} skin reviews first`;
}
