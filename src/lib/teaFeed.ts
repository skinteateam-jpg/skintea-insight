// The Tea feed's order and layout (Chi, 2026-12-21 and 2026-12-26). Pure.
// Order: "recent heat" (fires + comments x 2, falling with age), then, for a member with enough activity, a boost from what they
// opened, watched and reacted to, with every 5th slot kept for a post outside their taste. The score itself is computed by the
// database (tea_feed); this file only orders and lays out what it returns.
// Layout: two columns of uneven height. A post goes into the shorter column; after 3 text cards in a row a picture post is
// pulled forward; a full width Spill (a text only spill post, kind D2) comes after every 6 cards in the grid.

export type FeedScore = { id: string; createdAt: string; hot: number; affinity: number };

/** Every Nth slot of a personalized feed goes to a post the member's taste did not pick (about 20%). */
export const EXPLORE_EVERY = 5;

/** The heat formula the database uses, kept here so it can be tested and explained: (fires + 2 x comments + 1) / (hours + 2)^1.5. */
export function hotScore(fires: number, comments: number, createdAt: string, now: Date = new Date()): number {
  const hours = Math.max(0, (now.getTime() - new Date(createdAt).getTime()) / 3_600_000);
  return (Math.max(0, fires) + 2 * Math.max(0, comments) + 1) / Math.pow(hours + 2, 1.5);
}

function byScore(a: { score: number; createdAt: string; id: string }, b: { score: number; createdAt: string; id: string }) {
  if (b.score !== a.score) return b.score - a.score;
  if (b.createdAt !== a.createdAt) return b.createdAt < a.createdAt ? -1 : 1;
  return b.id < a.id ? -1 : b.id > a.id ? 1 : 0;
}

/** The feed's order. With no taste yet (every affinity 0), it is the heat order. */
export function rankFeed(scores: readonly FeedScore[]): string[] {
  const personalized = scores.some((s) => s.affinity > 0);
  const ranked = scores.map((s) => ({ ...s, score: s.hot * (1 + Math.max(0, s.affinity)) })).sort(byScore);
  if (!personalized) return ranked.map((s) => s.id);
  const explore = scores.filter((s) => !(s.affinity > 0)).map((s) => ({ ...s, score: s.hot })).sort(byScore);
  const used = new Set<string>();
  const out: string[] = [];
  let r = 0;
  let e = 0;
  while (out.length < scores.length) {
    const slot = out.length + 1;
    let next: string | null = null;
    if (slot % EXPLORE_EVERY === 0) {
      while (e < explore.length && used.has(explore[e].id)) e += 1;
      if (e < explore.length) next = explore[e].id;
    }
    if (!next) {
      while (r < ranked.length && used.has(ranked[r].id)) r += 1;
      if (r < ranked.length) next = ranked[r].id;
    }
    if (!next) break;
    used.add(next);
    out.push(next);
  }
  return out;
}

export type FeedCard = { id: string; hasPicture: boolean; isSpill: boolean };
export type FeedBlock = { type: "grid"; cards: string[] } | { type: "wide"; id: string };

/** Cards in the grid between two full width Spills. */
export const CARDS_BETWEEN_SPILLS = 6;
/** Text cards in a row before a picture post is pulled forward. */
export const MAX_TEXT_RUN = 3;

/** Turns the ranked posts into grid blocks and full width Spills, keeping the rank order as far as the two rules allow. */
/** `complete`: no more posts will load. Until then, Spills without 6 cards before them wait, so nothing moves when the next page arrives. */
export function arrangeFeed(cards: readonly FeedCard[], complete = true): FeedBlock[] {
  const wide = cards.filter((c) => c.isSpill && !c.hasPicture);
  const rest = cards.filter((c) => !(c.isSpill && !c.hasPicture));
  const blocks: FeedBlock[] = [];
  let grid: string[] = [];
  let textRun = 0;
  let w = 0;
  const queue = [...rest];
  while (queue.length) {
    let index = 0;
    if (textRun >= MAX_TEXT_RUN) {
      const picture = queue.findIndex((c) => c.hasPicture);
      if (picture >= 0) index = picture;
    }
    const [card] = queue.splice(index, 1);
    grid.push(card.id);
    textRun = card.hasPicture ? 0 : textRun + 1;
    if (grid.length === CARDS_BETWEEN_SPILLS && w < wide.length) {
      blocks.push({ type: "grid", cards: grid }, { type: "wide", id: wide[w].id });
      w += 1;
      grid = [];
    }
  }
  if (grid.length) blocks.push({ type: "grid", cards: grid });
  // Spills left over (few picture and text posts yet) show at the very end, once nothing more will load.
  if (complete) for (; w < wide.length; w += 1) blocks.push({ type: "wide", id: wide[w].id });
  return blocks;
}

/** Splits one grid block into two columns: each card goes into the column that is shorter so far. */
export function masonryColumns<T>(cards: readonly T[], height: (card: T) => number): [T[], T[]] {
  const columns: [T[], T[]] = [[], []];
  const heights = [0, 0];
  for (const card of cards) {
    const side = heights[1] < heights[0] ? 1 : 0;
    columns[side].push(card);
    heights[side] += height(card);
  }
  return columns;
}

/** The verdict line on a card: the post's own verdict, else the one product's, else how many products were rated. Never invented. */
export function cardVerdict(postVerdict: string | null | undefined, itemVerdicts: readonly (string | null | undefined)[]): string | null {
  if (postVerdict && postVerdict.trim()) return postVerdict.trim();
  const rated = itemVerdicts.filter((v): v is string => !!v && !!v.trim());
  if (rated.length === 0) return null;
  if (rated.length === 1) return rated[0];
  return `${rated.length} products rated`;
}

/** The small dot on a card: the author's skin type is the viewer's own. Unknown on either side shows nothing. */
export function sameSkinType(viewer: string | null | undefined, author: string | null | undefined): boolean {
  if (!viewer || !author) return false;
  return viewer.trim().toLowerCase() === author.trim().toLowerCase();
}
