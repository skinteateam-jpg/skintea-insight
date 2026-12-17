// Answers on a question post (kind D1, stage 5, 2026-12-16). Pure.
// A top-level comment on a question is an answer. It may carry one catalog product and a rating; a rated answer is
// that member's review of the product (never a My Shelf row). "Most mentioned in answers" only counts: no summary.
import { isCountedVerdict } from "./lookVerdicts";

export function isQuestionPost(kind: string | null | undefined): boolean {
  return kind === "D1";
}

export type AnswerProduct = { productId: string | null; verdict: string | null; parentId: string | null };
export type Mentioned = { productId: string; answers: number; usedIt: number };

/** Products named in answers (replies do not count): most answers first, then most "used it" (a counted rating). */
export function mostMentioned(answers: readonly AnswerProduct[]): Mentioned[] {
  const byProduct = new Map<string, Mentioned>();
  for (const answer of answers) {
    if (!answer.productId || answer.parentId) continue;
    const row = byProduct.get(answer.productId) ?? { productId: answer.productId, answers: 0, usedIt: 0 };
    row.answers += 1;
    if (isCountedVerdict(answer.verdict)) row.usedIt += 1;
    byProduct.set(answer.productId, row);
  }
  return [...byProduct.values()].sort((a, b) => b.answers - a.answers || b.usedIt - a.usedIt || a.productId.localeCompare(b.productId));
}

/** "3 answers · 2 used it" */
export function mentionedLabel(row: Mentioned): string {
  return `${row.answers} ${row.answers === 1 ? "answer" : "answers"} · ${row.usedIt} used it`;
}

/** Text for a product search box: letters, digits, spaces, apostrophes, & and hyphens only. This cleaning is what keeps
 *  the `.or()` filter safe (commas, brackets, dots, quotes, %, * and _ are removed), so keep it. */
export function cleanProductQuery(text: string): string {
  return text.replace(/[^\p{L}\p{N}\s'&-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
