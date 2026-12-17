// "Instead of" on a recreation of a look (kind B3, stage 3c, 2026-12-16). Pure.
// The choices are the catalog products used in the look page's breakdowns; the card says "Cheaper" only when both
// prices are known and the poster's product costs less. Nothing is guessed when a price is missing.

export type InsteadOfOption = { id: string; name: string; brand: string | null; price: number | null };

/** The catalog products of a look's breakdowns, each once, in the order first seen. */
export function insteadOfOptions(rows: readonly { id: string | null; name: string | null; brand?: string | null; price?: number | null }[]): InsteadOfOption[] {
  const seen = new Set<string>();
  const options: InsteadOfOption[] = [];
  for (const row of rows) {
    if (!row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    options.push({ id: row.id, name: row.name?.trim() || "Product", brand: row.brand ?? null, price: typeof row.price === "number" && Number.isFinite(row.price) ? row.price : null });
  }
  return options;
}

/** The options a product can replace: never itself. */
export function insteadOfChoices(options: readonly InsteadOfOption[], ownProductId: string | null): InsteadOfOption[] {
  return options.filter((option) => option.id !== ownProductId);
}

/** "Cheaper · $12 less" when both prices are known and the own product costs less; otherwise null. */
export function cheaperLabel(ownPrice: number | null | undefined, originalPrice: number | null | undefined): string | null {
  if (typeof ownPrice !== "number" || typeof originalPrice !== "number") return null;
  if (!Number.isFinite(ownPrice) || !Number.isFinite(originalPrice) || ownPrice <= 0 || originalPrice <= 0) return null;
  const diff = Math.round((originalPrice - ownPrice) * 100) / 100;
  if (diff <= 0) return null;
  return `Cheaper · $${Number.isInteger(diff) ? diff.toFixed(0) : diff.toFixed(2)} less`;
}
