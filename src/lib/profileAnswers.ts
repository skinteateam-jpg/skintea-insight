// What a profile shows about a member's answers (stage 6, 2026-12-18). Pure.
// Answers are not a tab. Under the name: "N found helpful" (all fires on their answers), which opens their answers,
// most fires first. "Knows about" comes only from products they used in answers (a counted rating) and the products
// in their own posts; an opinion-only answer counts for nothing. No points, ranks or badges.
import { isCountedVerdict } from "./lookVerdicts";

export type ProfileAnswer = { id: string; productId: string | null; verdict: string | null; category: string | null; createdAt: string };

export function helpfulTotal(fires: ReadonlyMap<string, number>, answerIds: readonly string[]): number {
  return answerIds.reduce((sum, id) => sum + (fires.get(id) ?? 0), 0);
}

export function helpfulLabel(total: number): string | null {
  return total > 0 ? `${total} found helpful` : null;
}

/** Most fires first, then newest. */
export function sortAnswers<T extends { id: string; createdAt: string }>(answers: readonly T[], fires: ReadonlyMap<string, number>): T[] {
  return [...answers].sort((a, b) => (fires.get(b.id) ?? 0) - (fires.get(a.id) ?? 0) || b.createdAt.localeCompare(a.createdAt));
}

/** Catalog categories, most often first (ties by name), from used products in answers and products in own posts. */
export function knowsAbout(answers: readonly ProfileAnswer[], postCategories: readonly (string | null)[], max = 4): string[] {
  const counts = new Map<string, number>();
  const add = (category: string | null) => { if (category) counts.set(category, (counts.get(category) ?? 0) + 1); };
  for (const answer of answers) if (answer.productId && isCountedVerdict(answer.verdict)) add(answer.category);
  for (const category of postCategories) add(category);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([category]) => category);
}

const RECOMMENDS = new Set(["Repurchased", "Would buy again"]);

/** For My Shelf: in how many of their answers they recommended each product (Repurchased or Would buy again). */
export function recommendedCounts(answers: readonly ProfileAnswer[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const answer of answers) {
    if (answer.productId && answer.verdict && RECOMMENDS.has(answer.verdict)) counts.set(answer.productId, (counts.get(answer.productId) ?? 0) + 1);
  }
  return counts;
}

export function recommendedLabel(count: number | undefined): string | null {
  if (!count) return null;
  return `Recommended in ${count} ${count === 1 ? "answer" : "answers"}`;
}
