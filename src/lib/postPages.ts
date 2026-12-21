// Skintea's own look pages and tip pages, and how a post connects to them (stage 3b, 2026-12-16). Pure.
//
// - A look page is made by name by any signed-in member ("Zendaya Met Gala 2026"), or automatically from someone
//   else's link that has makeup products. A tip page is made automatically from someone else's tip link (a quote
//   with no products). An own tip post (kind C5) is its own tip page.
// - One page per normalized name among name-only pages, and one page per link. The database repeats both rules
//   (post_pages_set_name_key, unique indexes).
// - The card's connection line and the tip results are worked out here.
import type { Department } from "./productDepartments";

export const PAGE_KINDS = ["look", "tip"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export const TRIED_RESULTS = ["Worked", "Kind of", "Didn't work for me"] as const;
export type TriedResult = (typeof TRIED_RESULTS)[number];

/** What an own post connected to a look page is: a recreation on your own face, or a guess at the products. */
export type LookIntent = "tried" | "guess";

/** Collapses spaces the way the database stores a name. */
export function cleanPageName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

/** The key two names share when they are the same page: lowercase, every non letter/digit run is one space. */
export function pageNameKey(name: string): string {
  return cleanPageName(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** A name a member may create a page with: 2 to 120 characters and at least one letter or digit. */
export function canCreatePageName(name: string): boolean {
  const clean = cleanPageName(name);
  // Whole characters, as the database counts them: an emoji is one, not two.
  const count = Array.from(clean).length;
  return count >= 2 && count <= 120 && pageNameKey(clean) !== "";
}

/** The page someone else's link joins automatically, by link: makeup → a look page; no products → a tip page. */
export function autoPageKindForQuote(input: { linkOwner: string | null; departments: readonly Department[] }): PageKind | null {
  if (input.linkOwner !== "other") return null;
  if (input.departments.includes("Makeup")) return "look";
  if (input.departments.length === 0) return "tip";
  return null;
}

export type Connection =
  | { type: "page"; pageId: string; kind: PageKind; name: string }
  | { type: "tip-post"; postId: string; name: string };

/** True when the connection is a tip, so the poster picks a result (Worked / Kind of / Didn't work for me). */
export function connectionIsTip(connection: Connection | null): boolean {
  return !!connection && (connection.type === "tip-post" || connection.kind === "tip");
}

export type ConnectionLineInput = {
  kind: string | null;
  page: { id: string; kind: string; name: string } | null;
  triedPost: { id: string; title: string | null; username?: string | null } | null;
  triedResult: string | null;
};
export type ConnectionLine = {
  label: string; to: "look" | "tip" | "post"; id: string;
  /** A tried tip on a tip page: the card names the tip's creator once it knows them ("Tried @x's tip · Worked"). */
  triedResult?: string;
};

/** "Tried @creator's tip · Worked" (design 2026-12-13). Null when the creator is unknown. */
export function triedTipLabel(creator: string | null | undefined, result: string | null | undefined): string | null {
  const name = creatorName(creator);
  if (!name) return null;
  const done = result && (TRIED_RESULTS as readonly string[]).includes(result) ? ` · ${result}` : "";
  return `Tried ${name}'s tip${done}`;
}

/** "@handle" for a handle, a display name ("Michelle Monroy") as it is: never "@" in front of a full name. Pure. */
export function creatorName(author: string | null | undefined): string | null {
  const text = (author ?? "").trim();
  if (!text) return null;
  // Handles are stored with "@" (TikTok, Instagram, Skintea usernames); anything else is a display name, kept as is
  // ("Doctorly" is a YouTube channel, not @Doctorly).
  return text;
}

/** The card's connection line (⑤), or null. Trends add a second line in a later stage. */
export function connectionLine(input: ConnectionLineInput): ConnectionLine | null {
  const result = input.triedResult && (TRIED_RESULTS as readonly string[]).includes(input.triedResult) ? ` · ${input.triedResult}` : "";
  if (input.triedPost) {
    const byCreator = triedTipLabel(input.triedPost.username ? `@${input.triedPost.username.replace(/^@/, "")}` : null, input.triedResult);
    if (byCreator) return { label: byCreator, to: "post", id: input.triedPost.id };
    const name = input.triedPost.title?.trim() || "this tip";
    return { label: `Tried ${name}${result}`, to: "post", id: input.triedPost.id };
  }
  const page = input.page;
  if (!page) return null;
  const to = page.kind === "tip" ? "tip" : "look";
  if (input.kind === "C5T") return { label: `Tried ${page.name}${result}`, to, id: page.id, triedResult: input.triedResult ?? "" };
  if (input.kind === "B3") return { label: `Recreating ${page.name}`, to, id: page.id };
  if (input.kind === "A2") return { label: `Guessing ${page.name}`, to, id: page.id };
  return { label: `More on ${page.name}`, to, id: page.id };
}

export type TriedCounts = Record<TriedResult, number> & { total: number };

/** Counts tried results; anything else is ignored. No percentages: those wait until there are enough. */
export function countTriedResults(results: readonly (string | null)[]): TriedCounts {
  const counts = { Worked: 0, "Kind of": 0, "Didn't work for me": 0, total: 0 } as TriedCounts;
  for (const result of results) {
    if (result && (TRIED_RESULTS as readonly string[]).includes(result)) {
      counts[result as TriedResult] += 1;
      counts.total += 1;
    }
  }
  return counts;
}

export type PagePost = { id: string; kind: string | null; fires: number | null; createdAt: string };
export type PageSections<T extends PagePost> = { label: string; posts: T[] }[];

/** The order of a page: look → breakdowns (quotes), guesses (most fires first), recreations; tip → shared, tried. */
export function pageSections<T extends PagePost>(pageKind: PageKind, posts: readonly T[]): PageSections<T> {
  const newest = (a: T, b: T) => b.createdAt.localeCompare(a.createdAt);
  const of = (kind: string) => posts.filter((post) => post.kind === kind);
  const sections = pageKind === "look"
    ? [
        { label: "Breakdowns", posts: posts.filter((post) => post.kind === "quote" || post.kind === "A1").sort(newest) },
        { label: "Guesses", posts: of("A2").sort((a, b) => (b.fires ?? 0) - (a.fires ?? 0) || newest(a, b)) },
        // Recreations by popularity (fires), like guesses (2026-12-12 design: "再現を人気順").
        { label: "Recreations", posts: of("B3").sort((a, b) => (b.fires ?? 0) - (a.fires ?? 0) || newest(a, b)) },
      ]
    : [
        { label: "Shared", posts: of("quote").sort(newest) },
        { label: "Tried it", posts: of("C5T").sort(newest) },
      ];
  return sections.filter((section) => section.posts.length > 0);
}

/** A look page with guesses and no breakdown says so once at the top (2026-12-12 design). */
export const GUESSES_ONLY_NOTE = "No official list yet · guessed by the community";
export function onlyGuesses(posts: readonly { kind: string | null }[]): boolean {
  return posts.some((post) => post.kind === "A2") && !posts.some((post) => post.kind === "quote" || post.kind === "A1");
}

export type ThumbCandidate = { id: string; kind: string | null; fires: number | null; createdAt: string; picture: string | null };
/** The small picture on a connection line: the page's top post with a picture, never the post being shown.
 *  Top = the original breakdown first, then most fires, then newest. None means the line shows its name only. */
export function connectionThumbnail(candidates: readonly ThumbCandidate[], currentPostId: string | null): string | null {
  const ranked = [...candidates].sort((a, b) =>
    Number(b.kind === "quote" || b.kind === "A1") - Number(a.kind === "quote" || a.kind === "A1") || (b.fires ?? 0) - (a.fires ?? 0) || b.createdAt.localeCompare(a.createdAt));
  return ranked.find((post) => post.id !== currentPostId && post.picture)?.picture ?? null;
}

/** "This look already has a page · Name · N posts" when someone pastes a link that already has a page. */
export function existingPageLine(name: string, kind: PageKind, posts: number): string {
  return `This ${kind === "tip" ? "tip" : "look"} already has a page · ${name} · ${posts} ${posts === 1 ? "post" : "posts"}`;
}

export type ConnectRequest = { target: "look" | "tip" | "tippost"; id: string; intent: LookIntent };

/** Reads "?connect=look:<id>&intent=guess" from a page's "I tried this" / "Guess the products" button. */
export function parseConnectRequest(connect: string | null, intent: string | null): ConnectRequest | null {
  const match = /^(look|tip|tippost):([0-9a-f-]{36})$/i.exec((connect ?? "").trim());
  if (!match) return null;
  const target = match[1].toLowerCase() as ConnectRequest["target"];
  return { target, id: match[2].toLowerCase(), intent: target === "look" && intent === "guess" ? "guess" : "tried" };
}


/** How a page is found by its link (2026-12-20): a TikTok video by its video number, so a short link
 *  (tiktok.com/@/video/ID once resolved) and a full link (tiktok.com/@name/video/ID) are one page; others exactly. */
export function sourceUrlMatch(url: string): { op: "eq"; value: string } | { op: "like"; value: string } {
  const id = /^https:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/]*\/video\/(\d{5,25})$/.exec(url)?.[1];
  return id ? { op: "like", value: `%tiktok.com/%/video/${id}` } : { op: "eq", value: url };
}
