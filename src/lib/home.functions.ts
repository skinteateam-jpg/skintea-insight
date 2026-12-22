import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { SKIN_TYPES } from "@/lib/opinionAggregate";
import type { SkinTypeKey } from "@/lib/skinTypes";
import {
  buildLines, clinicList, dayNumber, pickQuote, productCards, rankingTypeFor, rankLines, rotate, treatmentQuotes,
  type ClinicLink, type ClinicList, type FeedOpinion, type FeedProduct, type ProductCardData, type Quote, type TreatmentQuotes, type TreatmentStory,
} from "@/lib/homeFeed";

function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

type Client = ReturnType<typeof publicClient>;

// Every row of a query, past the 1000 row limit of one read. The order keeps pages from overlapping.
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

const readOpinions = (client: Client) => readAll<FeedOpinion>((from, to) => client
  .from("social_review_tags")
  .select("id,product_id,brand,product_family_name,sentiment,skin_type,platform,confidence,likes,content,source_url,disclosure")
  .in("sentiment", ["positive", "negative", "mixed"]).order("id").range(from, to));

const PRODUCT_COLS = "id,name,brand,image_url,category,subcategory,product_family_name";

export type HomeSkinKey = "none" | SkinTypeKey;
export type HomeTreatment = { name: string; slug: string; storyCount: number; quotes: TreatmentQuotes; clinics: ClinicList | null };

// What Home shows (Chi, 2026-12-21). The rules are the pure functions in homeFeed.ts. A card with too little data is
// left out, never filled in.
export const getHomeData = createServerFn({ method: "GET" }).handler(async () => {
  const client = publicClient();
  const now = new Date();
  const day = dayNumber(now);
  const [opinions, products, concernsResult, treatmentsResult, stories] = await Promise.all([
    readOpinions(client),
    readAll<FeedProduct>((from, to) => client.from("products").select(PRODUCT_COLS).eq("is_active", true).order("id").range(from, to)),
    client.from("concerns").select("slug,label").eq("is_active", true).order("sort_order"),
    client.from("treatments").select("id,name,slug").eq("active", true).not("slug", "is", null).order("slug"),
    readAll<TreatmentStory & { treatment_id: string }>((from, to) => client
      .from("treatment_reviews").select("id,treatment_id,verdict,content,subreddit,source_url,tag_confidence")
      .eq("platform", "reddit").not("tagged_at", "is", null).in("tag_confidence", ["high", "medium"]).order("id").range(from, to)),
  ]);
  if (concernsResult.error) throw concernsResult.error;
  if (treatmentsResult.error) throw treatmentsResult.error;

  const lines = buildLines(products, opinions);
  const cards = { none: productCards(lines, null, day) } as Record<HomeSkinKey, ProductCardData[]>;
  for (const skin of SKIN_TYPES) cards[skin] = productCards(lines, skin, day);

  const candidates = ((treatmentsResult.data ?? []) as Array<{ id: string; name: string; slug: string }>).flatMap((t) => {
    const own = stories.filter((s) => s.treatment_id === t.id);
    const quotes = treatmentQuotes(own, day);
    return quotes ? [{ ...t, storyCount: own.length, quotes }] : [];
  });
  const today = rotate(candidates, day)[0];
  let treatment: HomeTreatment | null = null;
  if (today) {
    const { data: links, error } = await client.from("clinic_treatments")
      .select("price_from,price_unit,field_provenance,clinic:clinics!inner(id,name,neighborhood,listing_filter)")
      .eq("treatment_id", today.id).eq("clinics.listing_filter", "passed");
    if (error) console.error("home clinics failed", error);
    treatment = { name: today.name, slug: today.slug, storyCount: today.storyCount, quotes: today.quotes, clinics: clinicList((links ?? []) as unknown as ClinicLink[], now) };
  }
  return { cards, concerns: (concernsResult.data ?? []) as Array<{ slug: string; label: string }>, treatment };
});

// "What did you run out of?" -> one category, ranked by what people said, everything else listed below.
export const getRankingData = createServerFn({ method: "GET" })
  .inputValidator((data: { type: string }) => data)
  .handler(async ({ data }) => {
    const type = rankingTypeFor(data.type);
    if (!type) return null;
    const client = publicClient();
    const [opinions, products] = await Promise.all([
      readOpinions(client),
      readAll<FeedProduct>((from, to) => {
        const query = client.from("products").select(PRODUCT_COLS).eq("is_active", true).eq("category", type.category);
        return (type.subcategory ? query.eq("subcategory", type.subcategory) : query).order("id").range(from, to);
      }),
    ]);
    const lines = buildLines(products, opinions);
    const { ranked, unranked } = rankLines(lines, type);
    const topRows = lines.find((l) => l.key === ranked[0]?.key)?.rows ?? [];
    const quotes = {} as Record<HomeSkinKey, { loved: Quote | null; notForThem: Quote | null }>;
    for (const skin of ["none", ...SKIN_TYPES] as HomeSkinKey[]) {
      const own = skin === "none" ? null : skin;
      quotes[skin] = { loved: pickQuote(topRows, "positive", own), notForThem: pickQuote(topRows, "negative", own) };
    }
    return { slug: type.slug, label: type.label, plural: type.plural, ranked, unranked, quotes };
  });

export const getConcernData = createServerFn({ method: "GET" })
  .inputValidator((data: { slug: string }) => data)
  .handler(async ({ data }) => {
    const client = publicClient();
    const { data: concern, error } = await client.from("concerns").select("id,slug,label").eq("slug", data.slug).eq("is_active", true).maybeSingle();
    if (error) throw error;
    if (!concern) return null;
    const [productLinks, treatmentLinks] = await Promise.all([
      client.from("product_concerns").select("product_id").eq("concern_id", concern.id).in("confidence", ["high", "medium"]),
      client.from("treatment_concerns").select("treatment_id").eq("concern_id", concern.id),
    ]);
    if (productLinks.error) throw productLinks.error;
    if (treatmentLinks.error) throw treatmentLinks.error;
    const productIds = [...new Set((productLinks.data ?? []).map((row) => row.product_id))];
    const treatmentIds = [...new Set((treatmentLinks.data ?? []).map((row) => row.treatment_id))];
    const [products, treatments] = await Promise.all([
      productIds.length ? client.from("products").select("id,name,brand,image_url,price,currency").in("id", productIds).eq("is_active", true).order("brand") : Promise.resolve({ data: [], error: null }),
      treatmentIds.length ? client.from("treatments").select("id,name,slug,subtitle,downtime,average_cost").in("id", treatmentIds).eq("active", true).order("sort_order") : Promise.resolve({ data: [], error: null }),
    ]);
    if (products.error) throw products.error;
    if (treatments.error) throw treatments.error;
    return { concern, products: products.data ?? [], treatments: treatments.data ?? [] };
  });