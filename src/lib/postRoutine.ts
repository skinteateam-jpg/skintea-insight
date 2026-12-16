// "In this order" (a skincare routine with AM / PM) and "Similar to" (pairs of similar products) on a post
// (stage 3a, 2026-12-16). Pure: the composer, the save and the card all read these rules.
//
// Routine: offered only when the post has 2 or more Skincare-department products. The poster opts in; the order is
// a list of draft item ids, saved as product_post_items.routine_order (1-based) with routine_am / routine_pm.
// Similar: an item may point to ONE other item of the same post (similar_to_position). An item that others point
// to is an original and cannot itself point anywhere, so there are no chains.

export const MIN_ROUTINE_ITEMS = 2;

/** True when "In this order" is offered: at least two Skincare-department products. */
export function canUseInThisOrder(skincareCount: number): boolean {
  return skincareCount >= MIN_ROUTINE_ITEMS;
}

/**
 * Keeps a saved order in step with the products on the post: ids that are gone or no longer eligible drop out,
 * newly eligible ids are added at the end. Returns null when fewer than two remain, so the routine switches off.
 */
export function syncRoutineOrder(order: readonly string[] | null, eligibleIds: readonly string[]): string[] | null {
  if (!order) return null;
  const eligible = new Set(eligibleIds);
  const kept = order.filter((id, index) => eligible.has(id) && order.indexOf(id) === index);
  const added = eligibleIds.filter((id) => !kept.includes(id));
  const next = [...kept, ...added];
  return next.length >= MIN_ROUTINE_ITEMS ? next : null;
}

/** Moves one id up (-1) or down (+1); a move past either end changes nothing. */
export function moveRoutineItem(order: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export type SimilarDraft = { id: string; similarTo: string | null };

/** The items `id` may be marked similar to: any other item that is not itself pointing somewhere. None for an original. */
export function similarTargets(items: readonly SimilarDraft[], id: string): string[] {
  if (items.some((item) => item.similarTo === id)) return [];
  return items.filter((item) => item.id !== id && item.similarTo === null).map((item) => item.id);
}

/** Drops links to removed items and any link that would make a chain; the first link written wins. */
export function cleanSimilar<T extends SimilarDraft>(items: readonly T[]): T[] {
  const ids = new Set(items.map((item) => item.id));
  const pointing = new Set<string>();
  const targets = new Set<string>();
  return items.map((item) => {
    const to = item.similarTo;
    const ok = !!to && to !== item.id && ids.has(to) && !targets.has(item.id) && !pointing.has(to);
    if (!ok) return to === null ? item : { ...item, similarTo: null };
    pointing.add(item.id);
    targets.add(to);
    return item;
  });
}

/** True when the post has at least one Similar pair. */
export function hasSimilarPairs(items: readonly SimilarDraft[]): boolean {
  return cleanSimilar(items).some((item) => item.similarTo !== null);
}

/* ---------- The card ---------- */

export type BoxItemFields = {
  position: number;
  routine_order?: number | null;
  routine_am?: boolean | null;
  routine_pm?: boolean | null;
  similar_to_position?: number | null;
};

export type BoxRow<T> = { item: T; number: number | null; similarTo: T | null };
export type BoxSection<T> = { key: string; label: string | null; rows: BoxRow<T>[] };

/**
 * The sections of a post's product box. Routine items come first, numbered: an "AM" and a "PM" section (an item set
 * to both shows in both), or one "In this order" section when no item has a time. The remaining items keep the
 * slot groups from `groupBySlot`. In every section an item marked Similar sits right after its original.
 */
export function productBoxSections<T extends BoxItemFields>(
  items: readonly T[],
  groupBySlot: (items: T[]) => { key: string; label: string | null; items: T[] }[],
): BoxSection<T>[] {
  const byPosition = new Map(items.map((item) => [item.position, item]));
  const originalOf = (item: T): T | null => {
    const to = item.similar_to_position;
    if (to == null || to === item.position) return null;
    const original = byPosition.get(to) ?? null;
    return original && original.similar_to_position == null ? original : null;
  };
  const followers = items.filter((item) => originalOf(item) !== null);
  const followerSet = new Set(followers);

  const withFollowers = (list: T[], numbered: boolean): BoxRow<T>[] => {
    const rows: BoxRow<T>[] = [];
    let n = 0;
    for (const item of list) {
      if (followerSet.has(item)) continue;
      rows.push({ item, number: numbered ? ++n : null, similarTo: null });
      for (const follower of followers) if (originalOf(follower) === item && list.includes(follower)) rows.push({ item: follower, number: null, similarTo: item });
    }
    // A follower whose original is in another section still shows here, under its own name.
    for (const item of list) if (followerSet.has(item) && !list.includes(originalOf(item) as T)) rows.push({ item, number: null, similarTo: originalOf(item) });
    return rows;
  };

  const routine = items
    .filter((item) => item.routine_order != null)
    .sort((a, b) => (a.routine_order as number) - (b.routine_order as number));
  const sections: BoxSection<T>[] = [];
  if (routine.length >= MIN_ROUTINE_ITEMS) {
    const am = routine.filter((item) => item.routine_am);
    const pm = routine.filter((item) => item.routine_pm);
    if (am.length || pm.length) {
      if (am.length) sections.push({ key: "routine-am", label: "AM", rows: withFollowers(am, true) });
      if (pm.length) sections.push({ key: "routine-pm", label: "PM", rows: withFollowers(pm, true) });
      const untimed = routine.filter((item) => !item.routine_am && !item.routine_pm);
      if (untimed.length) sections.push({ key: "routine-rest", label: "In this order", rows: withFollowers(untimed, true) });
    } else {
      sections.push({ key: "routine", label: "In this order", rows: withFollowers(routine, true) });
    }
  }
  const inRoutine = new Set(routine.length >= MIN_ROUTINE_ITEMS ? routine : []);
  const rest = items.filter((item) => !inRoutine.has(item));
  for (const group of groupBySlot(rest)) {
    const rows = withFollowers(group.items, false);
    if (rows.length) sections.push({ key: group.key, label: group.label, rows });
  }
  return sections;
}
