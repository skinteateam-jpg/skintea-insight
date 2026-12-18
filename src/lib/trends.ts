// Trends (stage 7, 2026-12-18). Pure. Mirrors the database functions trend_basic_key / trend_key exactly, so what
// the screen predicts is what the database links. Trends are pages Skintea creates; members only use hashtags.
// A hashtag joins a trend only when its key equals the trend's key or an alias. Similar never joins by itself.

/** Lowercase, letters and digits only, a trailing "makeup" / "look" / "looks" removed. */
export function trendBasicKey(tag: string | null | undefined): string {
  return (tag ?? "").toLowerCase().replace(/[^\p{L}\p{Nd}]+/gu, "").replace(/(makeup|looks|look)$/, "");
}

/** The basic key with a leading or trailing season or occasion word removed; "" for a season word alone or < 2. */
export function trendKey(tag: string | null | undefined, seasonKeys: readonly string[]): string {
  let key = trendBasicKey(tag);
  if (!key) return "";
  if (seasonKeys.includes(key)) return "";
  for (const word of [...seasonKeys].sort((a, b) => b.length - a.length)) {
    if (key.length > word.length && key.startsWith(word)) key = key.slice(word.length);
    if (key.length > word.length && key.endsWith(word)) key = key.slice(0, key.length - word.length);
  }
  key = key.replace(/(makeup|looks|look)$/, "");
  return key.length < 2 ? "" : key;
}

/** A season word as stored: letters and digits only ("date night" -> "datenight"). */
export function seasonWordKey(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{Nd}]+/gu, "");
}

/** The page address for a trend name: "Clean Girl" -> "clean-girl". */
export function trendSlug(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/** The hashtag a member adds when picking a trend: "Clean Girl" -> "#CleanGirl". */
export function trendHashtag(name: string): string {
  return `#${name.replace(/[^\p{L}\p{Nd}]+/gu, "")}`;
}

export const PAST_TREND_DAYS = 90;
/** Past trend: no new post for 90 days (a trend with no posts counts from the day it was made). The page stays. */
export function isPastTrend(lastPostAt: string | null, createdAt: string, now: Date = new Date()): boolean {
  const from = new Date(lastPostAt ?? createdAt).getTime();
  return now.getTime() - from > PAST_TREND_DAYS * 24 * 60 * 60 * 1000;
}

export type TrendSummary = { id: string; name: string; slug: string; createdAt: string; postCount: number; lastPostAt: string | null };
export type TrendAlias = { aliasKey: string; trendId: string };

/** Trends whose name or alias starts with what is typed, most used first. Empty input: all, most used first. */
export function trendSuggestions(input: string, trends: readonly TrendSummary[], aliases: readonly TrendAlias[], seasonKeys: readonly string[], limit = 5): TrendSummary[] {
  const raw = input.replace(/^#+/, "");
  const typed = raw.trim() ? (trendKey(raw, seasonKeys) || trendBasicKey(raw)) : "";
  const keyOf = new Map(trends.map((trend) => [trend.id, trendKey(trend.name, seasonKeys)]));
  const matches = trends.filter((trend) => !typed
    || (keyOf.get(trend.id) ?? "").startsWith(typed)
    || aliases.some((alias) => alias.trendId === trend.id && alias.aliasKey.startsWith(typed)));
  return [...matches].sort((a, b) => b.postCount - a.postCount || a.name.localeCompare(b.name)).slice(0, limit);
}

/** The trend a search exactly names (by its name or an alias), or null. */
export function trendForSearch(query: string, trends: readonly TrendSummary[], aliases: readonly TrendAlias[], seasonKeys: readonly string[]): TrendSummary | null {
  const key = trendKey(query.replace(/#/g, ""), seasonKeys);
  if (!key) return null;
  const byName = trends.find((trend) => trendKey(trend.name, seasonKeys) === key);
  if (byName) return byName;
  const alias = aliases.find((row) => row.aliasKey === key);
  return alias ? trends.find((trend) => trend.id === alias.trendId) ?? null : null;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

/** For the admin screen only: an existing trend that looks like a candidate key (one contains the other, or a
 *  couple of letters apart). A hint for Chi's decision; never applied by itself. */
export function similarTrend(candidateKey: string, trends: readonly TrendSummary[], aliases: readonly TrendAlias[], seasonKeys: readonly string[]): TrendSummary | null {
  const keys: { key: string; trendId: string }[] = [
    ...trends.map((trend) => ({ key: trendKey(trend.name, seasonKeys), trendId: trend.id })),
    ...aliases.map((alias) => ({ key: alias.aliasKey, trendId: alias.trendId })),
  ].filter((row) => row.key);
  let best: { trendId: string; score: number } | null = null;
  for (const row of keys) {
    const contains = row.key.length >= 3 && candidateKey.length >= 3 && (row.key.includes(candidateKey) || candidateKey.includes(row.key));
    const distance = editDistance(candidateKey, row.key);
    const close = distance <= (Math.max(candidateKey.length, row.key.length) >= 6 ? 2 : 1);
    if (!contains && !close) continue;
    const score = contains ? 0 : distance;
    if (!best || score < best.score) best = { trendId: row.trendId, score };
  }
  return best ? trends.find((trend) => trend.id === best!.trendId) ?? null : null;
}

/** The trend a recreation (B3) inherits: the trend most posts on its look page carry. */
export function inheritedTrend(pageTrendIds: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const id of pageTrendIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  let best: string | null = null;
  for (const [id, count] of counts) if (!best || count > (counts.get(best) ?? 0) || (count === counts.get(best) && id < best)) best = id;
  return best;
}
