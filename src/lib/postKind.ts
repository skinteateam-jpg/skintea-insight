// The automatic kind of a post from the shared post form (2026-12-16). The kind is never chosen by the poster and
// never shown; it is stored in product_posts.kind. Stage 3a added C3 and C4, stage 3b A2, B3 and C5T; later stages add B2 and "C5 tried": add a kind to
// POST_KINDS (and the database CHECK) and a rule to RULES, in the order it should win.
import { departmentOf, departmentOfTyped, type Department } from "./productDepartments";

export const POST_KINDS = ["quote", "A1", "A2", "B1", "B3", "C1", "C2", "C3", "C4", "C5", "C5T", "D1", "D2"] as const;
export type PostKind = (typeof POST_KINDS)[number];
export type LinkOwner = "mine" | "other";

export type ClassifyProduct = {
  /** products.category; null for a typed product. */
  category: string | null;
  subcategory?: string | null;
  /** The slot the poster put it under; decides the department of a typed product. */
  slot: string | null;
  /** True when the product is not in the catalog. */
  typed?: boolean;
  /** Not used by any rule yet; later kinds depend on it. */
  verdict?: string | null;
};

export type ClassifyInput = {
  linkOwner: LinkOwner | null;
  products: ClassifyProduct[];
  title: string;
  caption: string;
  isTip: boolean;
  /** At least one "Similar to" pair (stage 3a). A comparison, so it wins over a look. */
  hasSimilar?: boolean;
  /** "In this order" is set on 2 or more skincare products (stage 3a). */
  hasRoutine?: boolean;
  /**
   * Stage 3b: what the own post is connected to. A tip (a tip page or an own tip post) makes it "C5 tried";
   * a look page makes it a recreation (B3) or, when the poster is guessing the products, A2.
   */
  connection?: { kind: "look"; intent: "tried" | "guess" } | { kind: "tip" } | null;
  /** 2026-12-20: a makeup professional (profile setting) marked the post "This is my work on a client". */
  clientWork?: boolean;
  /** Opened from a product page's "Review this" (2026-12-20): one product is a review (C1), even a makeup one. */
  fromReview?: boolean;
};

/** Breakdowns of a look: someone else's link with the list (quote) or a makeup artist's own client work (A1). */
export function isBreakdownKind(kind: string | null | undefined): boolean {
  return kind === "quote" || kind === "A1";
}

export function endsWithQuestion(text: string | null | undefined): boolean {
  return /[?？]$/.test((text ?? "").trim());
}

export function productDepartment(product: ClassifyProduct): Department {
  return product.typed ? departmentOfTyped(product.slot) : departmentOf(product.category, product.subcategory);
}

type Facts = ClassifyInput & { departments: Department[]; asksQuestion: boolean };

/** First matching rule wins. */
const RULES: readonly (readonly [PostKind, (facts: Facts) => boolean])[] = [
  ["quote", (f) => f.linkOwner === "other"],
  // A1: a makeup artist's own work on a client (the face is the client's), only with makeup in it.
  // Not on a tried tip: client work is a look, never a tip result (2026-12-20 audit).
  ["A1", (f) => !!f.clientWork && f.departments.includes("Makeup") && f.connection?.kind !== "tip"],
  ["C5T", (f) => f.connection?.kind === "tip"],
  ["A2", (f) => f.connection?.kind === "look" && f.connection.intent === "guess"],
  ["B3", (f) => f.connection?.kind === "look" && f.connection.intent === "tried"],
  // A tip stays a tip with products in it (C5: "商品は任意", 2026-12-20 audit).
  ["C5", (f) => f.isTip && !endsWithQuestion(f.title)],
  ["C3", (f) => !!f.hasSimilar && f.departments.length >= 2],
  ["C1", (f) => !!f.fromReview && f.departments.length === 1],
  ["B1", (f) => f.departments.includes("Makeup")],
  ["C4", (f) => !!f.hasRoutine && f.departments.filter((d) => d === "Skincare").length >= 2],
  ["C1", (f) => f.departments.length === 1],
  ["C2", (f) => f.departments.length >= 2],
  ["D1", (f) => f.asksQuestion],
];

/** Pure. */
export function classifyPost(input: ClassifyInput): PostKind {
  const facts: Facts = {
    ...input,
    departments: input.products.map(productDepartment),
    asksQuestion: endsWithQuestion(input.title) || endsWithQuestion(input.caption),
  };
  return RULES.find(([, matches]) => matches(facts))?.[0] ?? "D2";
}

/** "This is a tip" is offered on an own post whose title does not end with "?", with or without products
 *  (design: only when it does not end with "?"; a tip's products are optional). Pure. */
export function showTipChip(input: { linkOwner: LinkOwner | null; productCount?: number; title: string; caption?: string }): boolean {
  return input.linkOwner !== "other" && !endsWithQuestion(input.title);
}
