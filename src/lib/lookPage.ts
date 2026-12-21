// Stage 9 (2026-12-19): what a look page shows above its posts, and person pages. Pure.
//
// Design (2026-12-12, Chi): a look page is one person's one look ("Sabrina Carpenter · Coachella 2024"). It shows
// the original, the person and occasion with "See all of <name>'s looks", a source line with View original, the team
// credits as written in the caption, "Added by" with the adder's one line (or a line made only from facts), Save look
// and I tried this (Shop all and Cheaper ways are not built, 12/18), the products step by step (2 per step, then
// "+ N more"), and "+ Something missing? Add a guess" only when a main part is missing.
// Nothing here is invented: every line is built from what the posts say.
import { groupItemsBySlot } from "./lookSlots";

/** "Sabrina Carpenter · Coachella 2024"; the person alone when there is no occasion; else the fallback name. */
export function lookPageTitle(person: string | null | undefined, occasion: string | null | undefined, fallback: string): string {
  const who = (person ?? "").replace(/\s+/g, " ").trim();
  const when = (occasion ?? "").replace(/\s+/g, " ").trim();
  if (who && when) return `${who} · ${when}`;
  if (who) return who;
  return fallback.replace(/\s+/g, " ").trim();
}

/** The name two people share when they are the same person. The database repeats this (people_set_name_key). */
export function personNameKey(name: string): string {
  // Letters and decimal digits only, like the database's [[:alnum:]] ("²" and "№" are dropped there too).
  // Strip first, then lowercase, in the database's order ("İ" lowercases to i + a dot mark, which stays).
  return name.replace(/[^\p{L}\p{Nd}]+/gu, "").toLowerCase();
}

/** The page address of a person: "Sabrina Carpenter" → "sabrina-carpenter". Letters outside a to z are dropped;
 *  a name with none left gets null and the caller adds a short id. */
export function personSlug(name: string): string | null {
  const slug = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.length >= 2 ? slug.slice(0, 80).replace(/-+$/, "") : null;
}

/** A person name a member may add: 2 to 80 characters with at least two letters or digits. */
export function canCreatePersonName(name: string): boolean {
  const clean = name.replace(/\s+/g, " ").trim();
  const count = Array.from(clean).length;
  return count >= 2 && count <= 80 && personNameKey(clean).length >= 2;
}

/** "Sabrina" from "Sabrina Carpenter", for "See all of Sabrina's looks". */
export function personFirstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name.trim();
}

export function seeAllLooksLabel(name: string): string {
  const first = personFirstName(name);
  return `See all of ${first}${/s$/i.test(first) ? "'" : "'s"} looks ›`;
}

/** A person whose name starts a typed look name: "Sabrina Carpenter Coachella 2024" → Sabrina Carpenter and
 *  "Coachella 2024". The longest matching name wins. Null when no person matches at a word boundary. */
export function splitPersonFromName<P extends { name: string }>(typed: string, people: readonly P[]): { person: P; occasion: string | null } | null {
  const clean = typed.replace(/\s+/g, " ").trim();
  const lower = clean.toLowerCase();
  let best: P | null = null;
  for (const person of people) {
    const name = person.name.replace(/\s+/g, " ").trim().toLowerCase();
    if (!name || !lower.startsWith(name)) continue;
    const next = lower.charAt(name.length);
    if (next && /[\p{L}\p{N}]/u.test(next)) continue;
    if (!best || name.length > best.name.trim().length) best = person;
  }
  if (!best) return null;
  const rest = clean.slice(best.name.replace(/\s+/g, " ").trim().length).replace(/^[\s·:,\-–—|]+/, "").trim();
  return { person: best, occasion: rest || null };
}

export const CREDIT_ROLES = [
  { key: "makeup", label: "Makeup by" },
  { key: "hair", label: "Hair by" },
  { key: "styling", label: "Styling by" },
] as const;
export type CreditKey = (typeof CREDIT_ROLES)[number]["key"];
export type Credits = Partial<Record<CreditKey, string>>;

/** Keeps only filled credits, trimmed, at most 80 characters each. Null when none are filled. */
export function cleanCredits(input: Partial<Record<string, string | null | undefined>>): Credits | null {
  const out: Credits = {};
  for (const role of CREDIT_ROLES) {
    const value = cutWhole((input[role.key] ?? "").replace(/\s+/g, " ").trim(), 80);
    if (value) out[role.key] = value;
  }
  return Object.keys(out).length ? out : null;
}

/** "Makeup by @x", "Hair by @y", in the fixed order. */
export function creditLines(credits: unknown): string[] {
  if (!credits || typeof credits !== "object" || Array.isArray(credits)) return [];
  const record = credits as Record<string, unknown>;
  return CREDIT_ROLES.flatMap((role) => {
    const value = typeof record[role.key] === "string" ? (record[role.key] as string).trim() : "";
    return value ? [`${role.label} ${value}`] : [];
  });
}

const PLATFORM_NAMES: Readonly<Record<string, string>> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", x: "X", threads: "Threads" };

/** The source line: whose words the list comes from. A breakdown → "From @x's caption on TikTok"; only guesses →
 *  "Guessed by @y" (and "and N others"). Null when there is nothing to name. */
export function pageSourceLine(input: {
  breakdown: { author: string | null; platform: string | null } | null;
  guessers: readonly string[];
}): string | null {
  if (input.breakdown) {
    const author = (input.breakdown.author ?? "").trim();
    const on = PLATFORM_NAMES[input.breakdown.platform ?? ""] ?? null;
    if (author) return `From ${author.startsWith("@") ? author : `@${author}`}'s caption${on ? ` on ${on}` : ""}`;
    return on ? `From the original post on ${on}` : null;
  }
  const names = [...new Set(input.guessers.map((name) => name.trim()).filter(Boolean))];
  if (!names.length) return null;
  const first = `@${names[0].replace(/^@/, "")}`;
  return names.length === 1 ? `Guessed by ${first}` : `Guessed by ${first} and ${names.length - 1} ${names.length === 2 ? "other" : "others"}`;
}

/** The one line under "Added by": the adder's own words (first line of their caption, 140 characters at most), or,
 *  when they wrote nothing, a line made only from facts ("12 products from this video · 4 sponsored"). */
export function addedByNote(input: { caption: string | null; productCount: number; prCount: number; fromVideo: boolean }): { text: string; quoted: boolean } | null {
  const own = (input.caption ?? "").split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
  if (own) return { text: Array.from(own).length > 140 ? `${cutWhole(own, 139)}…` : own, quoted: true };
  if (input.productCount <= 0) return null;
  const products = `${input.productCount} ${input.productCount === 1 ? "product" : "products"} from this ${input.fromVideo ? "video" : "post"}`;
  const pr = input.prCount > 0 ? ` · ${input.prCount} ${input.prCount === 1 ? "is" : "are"} sponsored` : "";
  return { text: `${products}${pr}`, quoted: false };
}

export type PageItem = {
  postId: string;
  postKind: string | null;
  position: number;
  slot: string | null;
  productId: string | null;
  freeName: string | null;
  shade: string | null;
  isPr: boolean;
  products?: { subcategory?: string | null } | null;
};

export type PageProduct<T extends PageItem> = {
  /** One row per product (or typed name) and shade. */
  key: string;
  item: T;
  /** On a guesses-only page: how many guesses name it. 0 on a breakdown. */
  guessedBy: number;
};

export type PageStep<T extends PageItem> = { key: string; label: string | null; shown: PageProduct<T>[]; more: PageProduct<T>[] };

const itemKey = (item: PageItem) => `${item.productId ?? `free:${(item.freeName ?? "").trim().toLowerCase()}`}|${(item.shade ?? "").trim().toLowerCase()}`;

/** The products the page lists by step. A breakdown (quote) exists → its items, the newest breakdown first, once each.
 *  Only guesses → every guessed product once, most guesses first, with the count. Each step shows 2, the rest
 *  open with "+ N more". `breakdownIds` are the breakdown posts, newest first. */
export function pageProductSteps<T extends PageItem>(items: readonly T[], breakdownIds: readonly string[], perStep = 2): PageStep<T>[] {
  const fromBreakdown = breakdownIds.length > 0;
  const rows = new Map<string, PageProduct<T>>();
  const guessers = new Map<string, Set<string>>();
  const pool = fromBreakdown
    ? breakdownIds.flatMap((id) => items.filter((item) => item.postId === id).sort((a, b) => a.position - b.position))
    : items.filter((item) => item.postKind === "A2");
  for (const item of pool) {
    if (!item.productId && !(item.freeName ?? "").trim()) continue;
    const key = itemKey(item);
    if (!fromBreakdown) {
      const set = guessers.get(key) ?? new Set<string>();
      set.add(item.postId);
      guessers.set(key, set);
    }
    if (!rows.has(key)) rows.set(key, { key, item, guessedBy: 0 });
  }
  const list = [...rows.values()].map((row) => ({ ...row, guessedBy: fromBreakdown ? 0 : guessers.get(row.key)?.size ?? 0 }));
  if (!fromBreakdown) list.sort((a, b) => b.guessedBy - a.guessedBy);
  const grouped = groupItemsBySlot(list.map((row) => ({ ...row, slot: row.item.slot, products: row.item.products ?? null })));
  return grouped.map((group) => ({
    key: group.key,
    label: group.label,
    shown: group.items.slice(0, perStep).map(({ key, item, guessedBy }) => ({ key, item, guessedBy })),
    more: group.items.slice(perStep).map(({ key, item, guessedBy }) => ({ key, item, guessedBy })),
  }));
}

/** The main parts of a face look. A breakdown that names none of one of these leaves room for a guess. */
export const MAIN_LOOK_PARTS = ["base", "cheeks", "eyes", "lips"] as const;

/** True when there is a breakdown and it leaves a main part empty: show "+ Something missing? Add a guess". */
export function showAddGuess(steps: readonly { key: string }[], hasBreakdown: boolean): boolean {
  if (!hasBreakdown) return false;
  const present = new Set(steps.map((step) => step.key));
  return MAIN_LOOK_PARTS.some((part) => !present.has(part));
}

/** "8 reviews on Skintea" from the count of rated posts on a product; null for none. */
export function reviewCountLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return `${count} ${count === 1 ? "review" : "reviews"}`;
}

/** Skintea reviews per product, the way a product page counts them: every rated item in a visible post (one per
 *  post) and every rated answer; "Just got it" is not a review (isCountedVerdict). */
export function countReviewsByProduct(
  items: readonly { productId: string | null; postId: string; verdict: string | null }[],
  answers: readonly { productId: string | null; answerId: string; verdict: string | null }[],
  counted: (verdict: string | null) => boolean,
): Map<string, number> {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const add = (productId: string | null, key: string, verdict: string | null) => {
    if (!productId || !counted(verdict) || seen.has(`${productId}|${key}`)) return;
    seen.add(`${productId}|${key}`);
    counts.set(productId, (counts.get(productId) ?? 0) + 1);
  };
  for (const row of items) add(row.productId, `post:${row.postId}`, row.verdict);
  for (const row of answers) add(row.productId, `answer:${row.answerId}`, row.verdict);
  return counts;
}

/** People a Tea search names: every word typed starts a word of the name ("sabrina", "carp", "sabrina c"); the
 *  typed words need 3 letters or digits in all. At most 3, the most looks first. */
export function peopleForSearch<P extends { name: string; looks: number }>(search: string, people: readonly P[]): P[] {
  const words = search.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.join("").length < 3) return [];
  return people
    .filter((person) => {
      const nameWords = person.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      return person.looks > 0 && words.every((word) => nameWords.some((nameWord) => nameWord.startsWith(word)));
    })
    .sort((a, b) => b.looks - a.looks || a.name.localeCompare(b.name))
    .slice(0, 3);
}

/** Cuts text to `max` whole characters (code points, as the database counts them), never half an emoji. */
export function cutWhole(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join("").trimEnd();
}
