// Server side of "skin type in search": reads the same browse_products RPC the page uses, joins what one skin
// type said (social_review_tags) at the family level the RPC already uses for its own numbers, and for
// "<Type> skin reviews first" ranks the whole matching list before cutting a page.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SENTIMENTS } from "@/lib/opinionAggregate";
import { familyKey, pageOf, rankForSkin, SKIN_SORT, skinStatsByFamily, type SkinStat, type SkinTagRow } from "@/lib/skinSearch";
import type { SkinTypeKey } from "@/lib/skinTypes";

export type BrowseRow = {
  id: string;
  brand: string;
  name: string;
  product_family_name: string | null;
  price: number | null;
  currency: string | null;
  image_url: string | null;
  category: string | null;
  subcategory: string | null;
  product_type: string | null;
  total_views: number | null;
  video_count: number | null;
  recommend_pct: number | null;
  decisive_tags: number | null;
  total_count: number;
};

export type SkinBrowseInput = {
  q?: string | undefined;
  category?: string | undefined;
  subcategory?: string | undefined;
  type?: string | undefined;
  brands?: string[] | undefined;
  min?: number | undefined;
  max?: number | undefined;
  sort: string;
  page: number;
  pageSize: number;
  skin: SkinTypeKey;
};

export type SkinBrowseResult = {
  rows: BrowseRow[];
  total: number;
  /** Per shown row id. null means the skin type numbers could not be read: show no skin type lines at all. */
  stats: Record<string, SkinStat> | null;
  /** True when the rows are in "<Type> skin reviews first" order. */
  ranked: boolean;
};

// browse_products never returns more than 100 rows per call (LEAST(..., 100) in the function).
const RPC_PAGE = 100;
const TAG_PAGE = 1000;
const ID_CHUNK = 150;
const PARALLEL = 6;

type Client = SupabaseClient<any, any, any>;

async function browsePage(client: Client, input: SkinBrowseInput, sort: string, offset: number, limit: number): Promise<BrowseRow[]> {
  const { data, error } = await client.rpc("browse_products", {
    p_q: input.q,
    p_category: input.category,
    p_subcategory: input.subcategory,
    p_product_type: input.type,
    p_brands: input.brands && input.brands.length > 0 ? input.brands : undefined,
    p_min_price: input.min,
    p_max_price: input.max,
    p_sort: sort,
    p_offset: offset,
    p_limit: limit,
  });
  if (error) throw error;
  return (data ?? []) as BrowseRow[];
}

/** Every matching family in Popular order. */
async function allPopular(client: Client, input: SkinBrowseInput): Promise<BrowseRow[]> {
  const first = await browsePage(client, input, "popular", 0, RPC_PAGE);
  const total = first.length > 0 ? Number(first[0]?.total_count ?? 0) : 0;
  const rows = [...first];
  const offsets: number[] = [];
  for (let offset = RPC_PAGE; offset < total; offset += RPC_PAGE) offsets.push(offset);
  for (let i = 0; i < offsets.length; i += PARALLEL) {
    const pages = await Promise.all(offsets.slice(i, i + PARALLEL).map((offset) => browsePage(client, input, "popular", offset, RPC_PAGE)));
    for (const page of pages) rows.push(...page);
  }
  // A family can only appear once, whatever the paging did.
  const seen = new Set<string>();
  return rows.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)));
}

/** What this skin type said, per product family. Throws when any read fails, so a failure never reads as "no reviews". */
export async function skinStats(client: Client, skin: SkinTypeKey): Promise<Map<string, SkinStat>> {
  const tags: SkinTagRow[] = [];
  for (let from = 0; ; from += TAG_PAGE) {
    const { data, error } = await client
      .from("social_review_tags")
      .select("id, product_id, sentiment, skin_type")
      .ilike("skin_type", skin)
      .in("sentiment", [...SENTIMENTS])
      .not("product_id", "is", null)
      .order("id", { ascending: true })
      .range(from, from + TAG_PAGE - 1);
    if (error) throw error;
    tags.push(...((data ?? []) as SkinTagRow[]));
    if ((data?.length ?? 0) < TAG_PAGE) break;
  }
  // The same members browse_products counts: active products outside Goods, grouped by family.
  const productIds = [...new Set(tags.map((tag) => tag.product_id).filter((id): id is string => Boolean(id)))];
  const familyOfProduct = new Map<string, string>();
  for (let i = 0; i < productIds.length; i += ID_CHUNK) {
    const { data, error } = await client
      .from("products")
      .select("id, product_family_name")
      .in("id", productIds.slice(i, i + ID_CHUNK))
      .eq("is_active", true)
      .or("category.is.null,category.neq.Goods");
    if (error) throw error;
    for (const product of (data ?? []) as { id: string; product_family_name: string | null }[]) {
      familyOfProduct.set(product.id, familyKey(product));
    }
  }
  return skinStatsByFamily(tags, skin, familyOfProduct);
}

function statsFor(rows: readonly BrowseRow[], stats: ReadonlyMap<string, SkinStat>): Record<string, SkinStat> {
  const out: Record<string, SkinStat> = {};
  for (const row of rows) {
    const stat = stats.get(familyKey(row));
    if (stat) out[row.id] = stat;
  }
  return out;
}

export async function browseForSkin(client: Client, input: SkinBrowseInput): Promise<SkinBrowseResult> {
  let stats: Map<string, SkinStat> | null = null;
  try {
    stats = await skinStats(client, input.skin);
  } catch (error) {
    console.error("skin type stats failed", error);
  }
  const offset = (input.page - 1) * input.pageSize;

  if (input.sort === SKIN_SORT && stats) {
    const ranked = rankForSkin(await allPopular(client, input), stats);
    const rows = pageOf(ranked, input.page, input.pageSize);
    return { rows, total: ranked.length, stats: statsFor(rows, stats), ranked: true };
  }

  // Another sort, or the skin type numbers failed: the normal list, one page.
  const rows = await browsePage(client, input, input.sort === SKIN_SORT ? "popular" : input.sort, offset, input.pageSize);
  const total = rows.length > 0 ? Number(rows[0]?.total_count ?? 0) : 0;
  return { rows, total, stats: stats ? statsFor(rows, stats) : null, ranked: false };
}
