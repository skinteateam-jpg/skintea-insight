// Everything Home and the category ranking pages decide (Chi, 2026-12-21). Pure functions: rows in, cards out.
//
// Opinions belong to a product line (brand + family name, or the product itself when it has no family), the same rows
// the product page counts for its line: rows tagged to any shade of the line plus rows that name only the line.
// Every percentage is Recommend / Don't / Mixed over all counted rows and needs MIN_TAGGED of them.
import { aggregate, isOpinionRow, MIN_TAGGED, opinionShares, SKIN_TYPES } from "@/lib/opinionAggregate";
import { formatClinicPrice, isPriceFresh, priceProvenance, priceSourceKey } from "@/lib/clinicPrices";
import { SKIN_TYPE_LABELS, type SkinTypeKey } from "@/lib/skinTypes";

export type FeedProduct = {
  id: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category: string | null;
  subcategory: string | null;
  product_family_name: string | null;
};
export type FeedOpinion = {
  id: string;
  product_id: string | null;
  brand: string | null;
  product_family_name: string | null;
  sentiment: string | null;
  skin_type: string | null;
  platform: string;
  confidence: string | null;
  likes: number | null;
  content: string | null;
  source_url: string | null;
  disclosure: string[] | null;
};
export type Shares = { rec: number; no: number; mix: number; n: number };
export type Quote = { text: string; source: string; url: string };
export type SkinFigure = { n: number; shares: Shares | null };
export type Line = {
  key: string;
  id: string; // the product page a tap opens
  name: string;
  brand: string;
  image: string | null;
  category: string | null;
  subcategory: string | null;
  shadeCount: number;
  rows: FeedOpinion[];
};

// ---------- lines ----------

const lineKey = (brand: string | null, family: string | null, fallback: string) =>
  family ? `${brand ?? ""}|${family}` : `id:${fallback}`;

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildLines(products: FeedProduct[], opinions: FeedOpinion[]): Line[] {
  const members = new Map<string, FeedProduct[]>();
  const keyOf = new Map<string, string>();
  for (const p of products) {
    const key = lineKey(p.brand, p.product_family_name, p.id);
    keyOf.set(p.id, key);
    push(members, key, p);
  }
  const rows = new Map<string, FeedOpinion[]>();
  for (const o of opinions) {
    if (!isOpinionRow(o)) continue;
    const key = o.product_id ? keyOf.get(o.product_id) : o.product_family_name ? lineKey(o.brand, o.product_family_name, "") : undefined;
    if (key && members.has(key)) push(rows, key, o);
  }
  return [...members.entries()].map(([key, list]) => {
    const own = rows.get(key) ?? [];
    const count = (id: string) => own.filter((r) => r.product_id === id).length;
    // The tap opens the member people talked about most; ties go to one with a picture, then by name.
    const lead = [...list].sort((a, b) =>
      count(b.id) - count(a.id) || Number(Boolean(b.image_url)) - Number(Boolean(a.image_url))
      || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))[0];
    return {
      key,
      id: lead.id,
      name: list.length > 1 ? lead.product_family_name ?? lead.name : lead.name,
      brand: lead.brand ?? "",
      image: lead.image_url ?? list.find((p) => p.image_url)?.image_url ?? null,
      category: lead.category,
      subcategory: lead.subcategory,
      shadeCount: list.length,
      rows: own,
    };
  });
}

export function sharesOf(rows: FeedOpinion[]): Shares | null {
  if (rows.length < MIN_TAGGED) return null;
  const a = aggregate(rows);
  const s = opinionShares(a.pos, a.neg, a.mix);
  return { rec: s.pos, no: s.neg, mix: s.mix, n: a.total };
}

const skinRows = (rows: FeedOpinion[], skin: SkinTypeKey) => rows.filter((r) => r.skin_type?.toLowerCase() === skin);

export function skinFigure(line: Pick<Line, "rows">, skin: SkinTypeKey): SkinFigure {
  const own = skinRows(line.rows, skin);
  return { n: own.length, shares: sharesOf(own) };
}

// ---------- quotes ----------

// A quote is a whole comment, never a cut one, so nothing is taken out of context. Comments that only make sense as a
// reply ("Same!", "yours"), questions, links, handles and anything marked as an ad are left out.
const QUOTE_MIN = 25;
const QUOTE_MAX = 140;
const REPLY_START = /^(same|yes+|yea|yeah|no,|me too|omg|istg|it did|both of|this is me|oh |nope|co sign|fr |update|thank|also|but )/i;
const NOT_STANDALONE = /https?:|www\.|@\w|\?|\b(your|yours|op)\b|\b(as well|too)[!.,]/i;

export function isQuotable(text: string | null, max = QUOTE_MAX): boolean {
  const t = (text ?? "").trim();
  return t.length >= QUOTE_MIN && t.length <= max && !REPLY_START.test(t) && !NOT_STANDALONE.test(t);
}

const CONFIDENCE: Record<string, number> = { high: 2, medium: 1 };
const confidenceOf = (value: string | null) => CONFIDENCE[String(value).toLowerCase()] ?? 0;
const PLATFORM: Record<string, string> = { tiktok: "TikTok comment", instagram: "Instagram comment", reddit: "Reddit" };
const oneLine = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

// Every disclosure marks a paid or gifted post except "states_no_ad", where the writer says it is not one.
const isAd = (r: FeedOpinion) => (r.disclosure ?? []).some((d) => d !== "states_no_ad");

export function pickQuote(rows: FeedOpinion[], sentiment: "positive" | "negative", skin: SkinTypeKey | null): Quote | null {
  const all = rows.filter((r) => r.sentiment === sentiment && r.source_url && !isAd(r) && confidenceOf(r.confidence) && isQuotable(r.content));
  const sameSkin = skin ? skinRows(all, skin) : [];
  const best = [...(sameSkin.length ? sameSkin : all)].sort((a, b) =>
    confidenceOf(b.confidence) - confidenceOf(a.confidence) || (b.likes ?? 0) - (a.likes ?? 0) || a.id.localeCompare(b.id))[0];
  if (!best?.source_url) return null;
  const type = SKIN_TYPES.find((s) => s === best.skin_type?.toLowerCase());
  return { text: oneLine(best.content), source: `${PLATFORM[best.platform] ?? best.platform}${type ? `, ${type} skin` : ""}`, url: best.source_url };
}

// ---------- the day ----------

// What Home features changes once a day at midnight in Los Angeles, the same for everyone.
export function dayNumber(now: Date): number {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
}

export function rotate<T>(list: T[], start: number): T[] {
  if (!list.length) return [];
  const i = ((start % list.length) + list.length) % list.length;
  return [...list.slice(i), ...list.slice(0, i)];
}

// ---------- product cards ----------

const HOME_CARDS = 2;
const HOME_MIN = 20; // the "everyone" card needs a fuller picture than the 10 opinion floor
const SPLIT = 10; // points: closer than this and people do not agree

export type ProductCardData = {
  id: string;
  name: string;
  brand: string;
  image: string;
  kicker: string;
  shares: Shares;
  note: string;
  loved: Quote;
  notForThem: Quote;
};

export function skinNote(figure: SkinFigure, skin: SkinTypeKey): string {
  const label = SKIN_TYPE_LABELS[skin];
  if (figure.shares) return `${label} skin: ${figure.shares.rec}% recommend, from ${figure.shares.n}.`;
  if (figure.n === 0) return `No opinions from ${skin} skin yet.`;
  return `${label} skin: ${figure.n} so far. Its own % shows at ${MIN_TAGGED}.`;
}

function kickerFor(s: Shares): string {
  if (Math.abs(s.rec - s.no) <= SPLIT) return "People can't agree on this one";
  return s.rec >= 70 ? "Most people recommend it" : "Everyone says";
}

// Home never becomes a list of the worst rated: a product most people did not like is on its own page and in the
// rankings, but it is not featured (Chi: "Negatives left in" means honest, not negative first).
const featurable = (s: Shares) => s.rec >= s.no - SPLIT;

export function productCards(lines: Line[], skin: SkinTypeKey | null, day: number): ProductCardData[] {
  const make = (line: Line, own: boolean): ProductCardData[] => {
    const everyone = sharesOf(line.rows);
    const figure = skin ? skinFigure(line, skin) : null;
    const shares = own ? figure?.shares : everyone;
    if (!shares || !everyone || !line.image || !featurable(shares)) return [];
    const loved = pickQuote(line.rows, "positive", skin);
    const notForThem = pickQuote(line.rows, "negative", skin);
    if (!loved || !notForThem) return [];
    const across = line.shadeCount > 1 ? ` across ${line.shadeCount} shades` : "";
    const note = own && skin
      ? `From ${shares.n} opinions by ${skin} skin. Everyone: ${everyone.rec}% recommend, from ${everyone.n}.`
      : `From ${shares.n} opinions${across}.${figure && skin ? ` ${skinNote(figure, skin)}` : ""}`;
    const kicker = own && skin ? `${SKIN_TYPE_LABELS[skin]} skin says` : kickerFor(shares);
    return [{ id: line.id, name: line.name, brand: line.brand, image: line.image, kicker, shares, note, loved, notForThem }];
  };
  const ordered = lines.filter((l) => l.rows.length >= MIN_TAGGED).sort((a, b) => b.rows.length - a.rows.length || a.key.localeCompare(b.key));
  const forSkin = skin ? ordered.flatMap((l) => make(l, true)) : [];
  const forAll = ordered.filter((l) => l.rows.length >= HOME_MIN).flatMap((l) => make(l, false));
  const out = rotate(forSkin, day).slice(0, HOME_CARDS);
  for (const card of rotate(forAll, day * HOME_CARDS)) {
    if (out.length >= HOME_CARDS) break;
    if (!out.some((c) => c.id === card.id)) out.push(card);
  }
  return out;
}

// ---------- ranking pages ----------

export const RANKING_TYPES = [
  { slug: "toner", label: "Toner", plural: "Toners", category: "Skincare", subcategory: "Toner" },
  { slug: "sunscreen", label: "Sunscreen", plural: "Sunscreens", category: "Suncare", subcategory: "Face Sunscreen" },
  { slug: "moisturizer", label: "Moisturizer", plural: "Moisturizers", category: "Skincare", subcategory: "Moisturizer" },
  { slug: "serum", label: "Serum", plural: "Serums", category: "Skincare", subcategory: "Serum" },
  { slug: "cleanser", label: "Cleanser", plural: "Cleansers", category: "Skincare", subcategory: "Cleanser" },
  { slug: "lip", label: "Lip", plural: "Lip products", category: "Lip", subcategory: null },
] as const;
export type RankingType = (typeof RANKING_TYPES)[number];

export const rankingTypeFor = (slug: string): RankingType | null => RANKING_TYPES.find((t) => t.slug === slug) ?? null;

export type RankedLine = {
  key: string;
  id: string;
  name: string;
  brand: string;
  image: string | null;
  shadeCount: number;
  shares: Shares;
  skin: Record<SkinTypeKey, SkinFigure>;
};
export type UnrankedLine = { key: string; id: string; name: string; brand: string; n: number };

export function rankLines(lines: Line[], type: { category: string; subcategory: string | null }) {
  const ranked: RankedLine[] = [];
  const unranked: UnrankedLine[] = [];
  for (const line of lines) {
    if (line.category !== type.category || (type.subcategory && line.subcategory !== type.subcategory)) continue;
    const { key, id, name, brand } = line;
    const shares = sharesOf(line.rows);
    if (!shares) unranked.push({ key, id, name, brand, n: line.rows.length });
    else ranked.push({
      key, id, name, brand, shares, image: line.image, shadeCount: line.shadeCount,
      skin: Object.fromEntries(SKIN_TYPES.map((s) => [s, skinFigure(line, s)])) as Record<SkinTypeKey, SkinFigure>,
    });
  }
  // Recommend %, then the one more people talked about, then A to Z. Nothing else moves a product.
  ranked.sort((a, b) => b.shares.rec - a.shares.rec || b.shares.n - a.shares.n || a.name.localeCompare(b.name));
  unranked.sort((a, b) => b.n - a.n || a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
  return { ranked, unranked };
}

// ---------- treatment card ----------

export type TreatmentStory = { id: string; verdict: string | null; content: string | null; subreddit: string | null; source_url: string | null; tag_confidence: string | null };
export type TreatmentQuotes = { yes: Quote; no: Quote };

// One whole story for each side; which one changes daily. Only high and medium confidence stories.
export function treatmentQuotes(rows: TreatmentStory[], day: number): TreatmentQuotes | null {
  const side = (verdict: string): Quote | null => {
    const fit = rows.filter((r) => r.verdict === verdict && r.source_url && confidenceOf(r.tag_confidence) && isQuotable(r.content, 160))
      .sort((a, b) => a.id.localeCompare(b.id));
    const r = rotate(fit, day)[0];
    return r?.source_url ? { text: oneLine(r.content), source: r.subreddit ? `r/${r.subreddit}` : "Reddit", url: r.source_url } : null;
  };
  const yes = side("worth_it");
  const no = side("not_worth_it");
  return yes && no ? { yes, no } : null;
}

// ---------- clinics ----------

export type ClinicLink = {
  price_from: number | string | null;
  price_unit: string | null;
  field_provenance: unknown;
  clinic: { id: string; name: string; neighborhood: string | null };
};
export type ClinicRow = { id: string; name: string; area: string; price: string };
export type ClinicList = { rows: ClinicRow[]; total: number; pricedAt: string | null };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Clinics that list one treatment, lowest listed price first. Only prices in one unit are compared ("$12 per unit"
// against "$150 per area" says nothing), a chain counts once, and a price older than the site's limit is never shown.
// Position is never sold and nothing here is a recommendation.
export function clinicList(links: ClinicLink[], now: Date, limit = 3): ClinicList | null {
  if (!links.length) return null;
  type Priced = { value: number; unit: string; at: string; id: string; name: string; areas: string[] };
  const byUnit = new Map<string, Map<string, Priced>>();
  for (const l of links) {
    const value = l.price_from == null ? NaN : Number(l.price_from);
    const prov = priceProvenance(l.field_provenance);
    if (!Number.isFinite(value) || !l.price_unit || !prov.recordedAt || !isPriceFresh(prov.recordedAt, now)) continue;
    // A starting price and a per session price are both the price of one visit.
    const group = l.price_unit === "starting_from" ? "per_session" : l.price_unit;
    const sources = byUnit.get(group) ?? new Map<string, Priced>();
    byUnit.set(group, sources);
    const { key } = priceSourceKey(l.clinic.id, prov);
    const area = l.clinic.neighborhood ?? "";
    const seen = sources.get(key);
    if (!seen) {
      sources.set(key, { value, unit: l.price_unit, at: prov.recordedAt, id: l.clinic.id, name: l.clinic.name, areas: area ? [area] : [] });
      continue;
    }
    if (area && !seen.areas.includes(area)) seen.areas.push(area);
    if (value < seen.value) Object.assign(seen, { value, unit: l.price_unit, id: l.clinic.id, at: prov.recordedAt });
  }
  const total = new Set(links.map((l) => l.clinic.id)).size;
  const main = [...byUnit.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0]?.[1];
  const shown = [...(main?.values() ?? [])].sort((a, b) => a.value - b.value || a.name.localeCompare(b.name)).slice(0, limit);
  if (!shown.length) return { rows: [], total, pricedAt: null };
  const oldest = new Date(shown.map((s) => s.at).sort()[0]);
  return {
    rows: shown.map((s) => ({ id: s.id, name: s.name, area: s.areas.sort().join(" and "), price: formatClinicPrice(s.value, s.unit) })),
    total,
    pricedAt: `${MONTHS[oldest.getUTCMonth()]} ${oldest.getUTCFullYear()}`,
  };
}
