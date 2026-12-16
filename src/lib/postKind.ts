// The automatic kind of a post from the shared post form (2026-12-16). The kind is never chosen by the poster and
// never shown; it is stored in product_posts.kind. Stage 3a added C3 and C4; later stages add B2, B3 and "C5 tried": add a kind to
// POST_KINDS (and the database CHECK) and a rule to RULES, in the order it should win.
import { departmentOf, departmentOfTyped, type Department } from "./productDepartments";

export const POST_KINDS = ["quote", "B1", "C1", "C2", "C3", "C4", "C5", "D1", "D2"] as const;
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
};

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
  ["C3", (f) => !!f.hasSimilar && f.departments.length >= 2],
  ["B1", (f) => f.departments.includes("Makeup")],
  ["C4", (f) => !!f.hasRoutine && f.departments.filter((d) => d === "Skincare").length >= 2],
  ["C1", (f) => f.departments.length === 1],
  ["C2", (f) => f.departments.length >= 2],
  ["D1", (f) => f.asksQuestion],
  ["C5", (f) => f.isTip],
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

/** "This is a tip" is offered only on an own post with no products that does not read as a question. Pure. */
export function showTipChip(input: { linkOwner: LinkOwner | null; productCount: number; title: string; caption: string }): boolean {
  return input.linkOwner !== "other" && input.productCount === 0 && !endsWithQuestion(input.title) && !endsWithQuestion(input.caption);
}
