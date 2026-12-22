import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { relatedLookCandidates, type RelatedLook } from "@/lib/lookThumbnails";

/** Public eligibility first; private save rows are used only to rank eligible candidates. */
export async function findRelatedLooks(postId: string): Promise<{ looks: RelatedLook[] }> {
    // Source and candidate eligibility use public RLS; admin access is reserved for save ranking.
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const publicClient = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      } },
    });
    const source = await publicClient.from("product_posts").select("id").eq("id", postId).eq("post_type", "look-tea").maybeSingle();
    if (source.error || !source.data) return { looks: [] };
    const own = await publicClient.from("product_post_items").select("product_id")
      .eq("post_id", postId).not("product_id", "is", null);
    if (own.error) { console.error("related looks: own items read failed", own.error.message); return { looks: [] }; }
    const productIds = [...new Set((own.data ?? []).map((row) => row.product_id).filter((id): id is string => !!id))];
    if (!productIds.length) return { looks: [] };

    const shared = await publicClient.from("product_post_items").select("post_id")
      .in("product_id", productIds).neq("post_id", postId).limit(2000);
    if (shared.error) { console.error("related looks: shared items read failed", shared.error.message); return { looks: [] }; }
    const postIds = [...new Set((shared.data ?? []).map((row) => row.post_id))].slice(0, 300);
    if (!postIds.length) return { looks: [] };

    const posts = await publicClient.from("product_posts").select("id, user_id, title, photo_urls, created_at, link_cover_path, link_status")
      .in("id", postIds).eq("post_type", "look-tea");
    if (posts.error) { console.error("related looks: posts read failed", posts.error.message); return { looks: [] }; }
    const candidates = relatedLookCandidates(posts.data ?? [], process.env["VITE_SUPABASE_URL"] ?? process.env["SUPABASE_URL"] ?? null);
    if (!candidates.length) return { looks: [] };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const saves = await supabaseAdmin.from("saved_posts").select("post_id")
      .eq("post_type", "product").in("post_id", candidates.map((post) => post.id));
    if (saves.error) console.error("related looks: saves read failed", saves.error.message);
    const saveCount = new Map<string, number>();
    for (const row of saves.data ?? []) saveCount.set(row.post_id, (saveCount.get(row.post_id) ?? 0) + 1);

    candidates.sort((a, b) =>
      (saveCount.get(b.id) ?? 0) - (saveCount.get(a.id) ?? 0) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return { looks: candidates.slice(0, 6).map(({ id, title, photoUrl, ...rest }) => ({ id, ...("userId" in rest ? { userId: rest.userId } : {}), title, photoUrl })) };
}
