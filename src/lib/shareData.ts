// Reads the little a share card needs (title, a line, a picture) for a post, look, tip, person or trend page.
// Runs in the route loader, so it is in the page's HTML when Instagram, LINE or iMessage read the link. Public reads
// only; a hidden post is not readable by the public (RLS), so it never feeds a card. Any failure gives a plain card.
import { supabase } from "@/integrations/supabase/client";
import { coverUrl, gridThumbnail } from "@/lib/postMedia";
import { lookPageTitle } from "@/lib/lookPage";
import type { ShareInput } from "@/lib/shareMeta";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const db = supabase as any;
const picture = (row: any): string | null =>
  gridThumbnail(Array.isArray(row?.photo_urls) ? row.photo_urls : [], coverUrl(SUPABASE_URL, row?.link_cover_path, row?.link_status));
const firstLine = (text: string | null | undefined) => (text ?? "").split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? null;

async function safe(read: () => Promise<ShareInput | null>): Promise<ShareInput | null> {
  try { return await read(); } catch { return null; }
}

export function postShare(postId: string) {
  return safe(async () => {
    const { data } = await db.from("product_posts").select("title, body, photo_urls, link_cover_path, link_status").eq("id", postId).is("hidden_at", null).maybeSingle();
    if (!data) return null;
    return { title: data.title || firstLine(data.body), description: data.title ? firstLine(data.body) : null, image: picture(data) };
  });
}

export function pageShare(pageId: string) {
  return safe(async () => {
    const { data: page } = await db.from("post_pages").select("id, kind, name, occasion, person:people!post_pages_person_id_fkey(name)").eq("id", pageId).maybeSingle();
    if (!page) return null;
    const person = Array.isArray(page.person) ? page.person[0] : page.person;
    const { data: posts } = await db.from("product_posts").select("kind, photo_urls, link_cover_path, link_status").eq("page_id", pageId).is("hidden_at", null)
      .order("created_at", { ascending: true }).limit(20);
    const rows = (posts ?? []) as any[];
    const original = rows.find((row) => row.kind === "quote" && picture(row)) ?? rows.find((row) => picture(row));
    const count = rows.length;
    const title = page.kind === "look" ? lookPageTitle(person?.name, page.occasion, page.name) : page.name;
    const what = page.kind === "look" ? "The products behind this look" : "A beauty tip";
    return { title, description: count ? `${what}, with ${count} ${count === 1 ? "post" : "posts"} on Skintea.` : `${what} on Skintea.`, image: original ? picture(original) : null };
  });
}

export function personShare(slug: string) {
  return safe(async () => {
    const { data } = await db.from("people").select("name").eq("slug", slug).maybeSingle();
    return data ? { title: `${data.name}'s looks`, description: `Every ${data.name} look on Skintea, with the products behind it.` } : null;
  });
}

export function trendShare(slug: string) {
  return safe(async () => {
    const { data } = await db.from("trends").select("name").eq("slug", slug).maybeSingle();
    return data ? { title: data.name, description: `Real people trying ${data.name}, and the products they used.` } : null;
  });
}
