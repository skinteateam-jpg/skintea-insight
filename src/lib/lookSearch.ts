// Look Tea "Add products": shade-level catalog search and the "Most used" shortcut (2026-12-13).
// The whole active catalog is read once when the sheet opens; matching and ranking happen here, with no request per
// keystroke. Everything returned is a real catalog row; nothing is invented.
import { groupProductFamilies, type CatalogRow, type ProductFamily } from "./lookSlots";

/** Text as the search compares it: lower case, no accents or apostrophes, punctuation and dashes as spaces; a dot stays only inside a number ("5.5"). */
export function normalizeSearchText(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ")
    .replace(/\s+/g, " ").trim();
}

/** The typed words, at most 6. */
export function queryWords(term: string): string[] {
  return normalizeSearchText(term).split(" ").filter(Boolean).slice(0, 6);
}

type Haystack = { tokens: string[]; text: string; squashed: string };

function haystack(parts: (string | null | undefined)[]): Haystack {
  const text = normalizeSearchText(parts.filter(Boolean).join(" "));
  return { tokens: text ? text.split(" ") : [], text, squashed: text.replace(/[ .]/g, "") };
}

/** Edit distance (a swap of neighbours counts once), cut off above `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, (prev2[j - 2] ?? 0) + 1);
      row.push(best);
    }
    prev2 = prev;
    prev = row;
  }
  return prev[b.length] ?? max + 1;
}

/**
 * How well one typed word is found: 3 a whole word, 2 the start of a word, 1 inside a word (3+ letters, no digits; 4+
 * letters may also run across a dash or space, "juicebox"), 0.5 a near miss when typos are allowed (4+ letters, no
 * digits: one wrong letter, two from 8 letters), 0 not found.
 */
function grade(word: string, hay: Haystack, fuzzy: boolean): number {
  if (hay.tokens.includes(word)) return 3;
  if (hay.tokens.some((token) => token.startsWith(word))) return 2;
  // A number is a shade code: "5.5" finds "5.5" and "5.5N", never "15.5".
  if (/\d/.test(word)) return 0;
  if (word.length >= 3 && hay.text.includes(word)) return 1;
  if (word.length >= 4 && hay.squashed.includes(word)) return 1;
  if (!fuzzy || word.length < 4) return 0;
  const max = word.length >= 8 ? 2 : 1;
  const near = hay.tokens.some((token) => !/\d/.test(token) && token.length >= 3
    && (editDistance(word, token, max) <= max || (token.length > word.length && editDistance(word, token.slice(0, word.length), max) <= max)));
  return near ? 0.5 : 0;
}

/** Whether every typed word is somewhere in the text (for the flat My Shelf / Saved / Used lists). Pure. */
export function textMatchesQuery(text: string, term: string): boolean {
  const hay = haystack([text]);
  return queryWords(term).every((word) => grade(word, hay, false) > 0);
}

type IndexedFamily = {
  family: ProductFamily;
  /** Brand, family name and aliases: what the product is called whatever the shade. */
  hay: Haystack;
  variants: { row: CatalogRow; hay: Haystack; shade: Haystack }[];
};
export type SearchIndex = IndexedFamily[];

/** The catalog prepared for searching: one entry per product family, size duplicates of a shade already collapsed. Pure. */
export function buildSearchIndex(rows: CatalogRow[]): SearchIndex {
  return groupProductFamilies(rows, Number.POSITIVE_INFINITY).families.map((family) => ({
    family,
    hay: haystack([family.brand, family.name, ...family.variants.flatMap((row) => row.aliases ?? [])]),
    variants: family.variants.map((row) => ({
      row,
      hay: haystack([row.name, row.shade_name, row.size_variant]),
      shade: haystack([row.shade_name]),
    })),
  }));
}

/** A search result: one shade (one tap adds it), or a product family that opens its shades. */
export type SearchHit =
  | { kind: "shade"; key: string; family: ProductFamily; row: CatalogRow }
  | { kind: "family"; key: string; family: ProductFamily };

export type SearchResult = { hits: SearchHit[]; total: number; /** True when nothing matched as typed and near misses are shown. */ fuzzy: boolean };

type Scored = { hit: SearchHit; exact: number; owned: number; quality: number; label: string };

function run(index: SearchIndex, words: string[], options: SearchOptions, fuzzy: boolean): Scored[] {
  const out: Scored[] = [];
  for (const entry of index) {
    if (options.inScope && !entry.family.variants.some(options.inScope)) continue;
    const { family } = entry;
    let familyQuality = 0;
    const rest: string[] = [];
    for (const word of words) {
      const found = grade(word, entry.hay, fuzzy);
      if (found > 0) familyQuality += found; else rest.push(word);
    }
    const sortName = `${family.brand} ${family.name}`.toLowerCase();
    if (rest.length === 0) {
      // Every word is in the product itself: the family row, or the product when it has a single row.
      const single = family.variants.length === 1 ? family.variants[0] : undefined;
      const owned = family.variants.some((row) => options.owned?.has(options.keyOf(row))) ? 1 : 0;
      out.push({
        hit: single ? { kind: "shade", key: single.id, family, row: single } : { kind: "family", key: family.key, family },
        exact: 0, owned, quality: familyQuality, label: sortName,
      });
      continue;
    }
    // Some words are not in the product: they must be in a shade (or that row's own name or size).
    for (const variant of entry.variants) {
      if (options.inScope && !options.inScope(variant.row)) continue;
      let quality = familyQuality;
      let ok = true;
      let whole = true;
      for (const word of rest) {
        const found = grade(word, variant.hay, fuzzy);
        if (found === 0) { ok = false; break; }
        quality += found;
        if (grade(word, variant.shade, false) < 3) whole = false;
      }
      if (!ok) continue;
      // "Exact" = each of those words is a whole word of the shade name; best when they are the entire name.
      const entire = whole && new Set(variant.shade.tokens).size <= rest.length;
      out.push({
        hit: { kind: "shade", key: variant.row.id, family, row: variant.row },
        exact: whole ? 1 : 0, owned: options.owned?.has(options.keyOf(variant.row)) ? 1 : 0,
        quality: quality + (entire ? 1 : 0), label: `${sortName} ${variant.shade.text}`,
      });
    }
  }
  return out;
}

export type SearchOptions = {
  /** What makes a catalog row the same pick as one the poster already has (lookPickKey). */
  keyOf: (row: CatalogRow) => string;
  /** Picks on the poster's shelf or used in their looks; these rank above other matches. */
  owned?: Set<string>;
  /** Limits the search to a makeup step. */
  inScope?: (row: CatalogRow) => boolean;
  limit?: number;
};

/**
 * Catalog search at shade level. Every typed word must be found (any order, any letter case, partial words, punctuation
 * and dashes ignored) in brand + product family + aliases, or else in a shade's own name. A query that needs the shade
 * ("rhode juice", "armani 5.5") returns shade rows; one that matches only the product ("luminous silk") returns the
 * family. Order: exact shade matches, then what the poster has on their shelf or used before, then match quality, then
 * brand and name. When nothing matches as typed, near misses (small typos) are returned instead. Pure.
 */
export function searchCatalog(index: SearchIndex, term: string, options: SearchOptions): SearchResult {
  const words = queryWords(term);
  if (words.length === 0) return { hits: [], total: 0, fuzzy: false };
  let scored = run(index, words, options, false);
  let fuzzy = false;
  if (scored.length === 0) { scored = run(index, words, options, true); fuzzy = scored.length > 0; }
  scored.sort((a, b) => b.exact - a.exact || b.owned - a.owned || b.quality - a.quality || a.label.localeCompare(b.label, undefined, { numeric: true }));
  return { hits: scored.slice(0, options.limit ?? 40).map((entry) => entry.hit), total: scored.length, fuzzy };
}

/**
 * "Most used": the products that are in at least `min` (2) of the poster's own looks, most looks first (ties: used most
 * recently), each with its usual shade: the shade used in the most looks (ties: the most recent). `recency` is the
 * look's place from the newest (0). A product counts once per look whatever its shade. Pure.
 */
export function mostUsed<T>(uses: { product: string; shade: string; postId: string; recency: number; pick: T }[], min = 2): T[] {
  type Shade = { posts: Set<string>; recency: number; pick: T };
  const products = new Map<string, { posts: Set<string>; recency: number; shades: Map<string, Shade> }>();
  for (const use of uses) {
    const product = products.get(use.product) ?? { posts: new Set<string>(), recency: use.recency, shades: new Map<string, Shade>() };
    products.set(use.product, product);
    product.posts.add(use.postId);
    product.recency = Math.min(product.recency, use.recency);
    const shade = product.shades.get(use.shade);
    if (!shade) product.shades.set(use.shade, { posts: new Set([use.postId]), recency: use.recency, pick: use.pick });
    else {
      shade.posts.add(use.postId);
      if (use.recency < shade.recency) { shade.recency = use.recency; shade.pick = use.pick; }
    }
  }
  return [...products.values()]
    .filter((product) => product.posts.size >= min)
    .sort((a, b) => b.posts.size - a.posts.size || a.recency - b.recency)
    .flatMap((product) => {
      const usual = [...product.shades.values()].sort((a, b) => b.posts.size - a.posts.size || a.recency - b.recency)[0];
      return usual ? [usual.pick] : [];
    });
}
