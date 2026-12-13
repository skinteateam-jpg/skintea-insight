// "More looks with these products" on a Look Tea post page (2026-12-13).
// Runs on the server because the order uses save counts and saved_posts rows are private to their owners:
// only the resulting order leaves this function, never who saved what and never a count.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type RelatedLook = { id: string; title: string | null; photoUrl: string };

export const getRelatedLooks = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ postId: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<{ looks: RelatedLook[] }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const own = await supabaseAdmin.from("product_post_items").select("product_id")
      .eq("post_id", data.postId).not("product_id", "is", null);
    if (own.error) { console.error("related looks: own items read failed", own.error.message); return { looks: [] }; }
    const productIds = [...new Set((own.data ?? []).map((row) => row.product_id).filter((id): id is string => !!id))];
    if (!productIds.length) return { looks: [] };

    const shared = await supabaseAdmin.from("product_post_items").select("post_id")
      .in("product_id", productIds).neq("post_id", data.postId).limit(2000);
    if (shared.error) { console.error("related looks: shared items read failed", shared.error.message); return { looks: [] }; }
    const postIds = [...new Set((shared.data ?? []).map((row) => row.post_id))].slice(0, 300);
    if (!postIds.length) return { looks: [] };

    const posts = await supabaseAdmin.from("product_posts").select("id, title, photo_urls, created_at")
      .in("id", postIds).eq("post_type", "look-tea");
    if (posts.error) { console.error("related looks: posts read failed", posts.error.message); return { looks: [] }; }
    // A tile is the look's own main photo. A look without one gets no tile, never a stand-in.
    const candidates = (posts.data ?? []).flatMap((post) => {
      const photoUrl = post.photo_urls?.[0];
      return photoUrl ? [{ id: post.id as string, title: post.title, photoUrl, createdAt: post.created_at ?? "" }] : [];
    });
    if (!candidates.length) return { looks: [] };

    const saves = await supabaseAdmin.from("saved_posts").select("post_id")
      .eq("post_type", "product").in("post_id", candidates.map((post) => post.id));
    if (saves.error) console.error("related looks: saves read failed", saves.error.message);
    const saveCount = new Map<string, number>();
    for (const row of saves.data ?? []) saveCount.set(row.post_id, (saveCount.get(row.post_id) ?? 0) + 1);

    candidates.sort((a, b) =>
      (saveCount.get(b.id) ?? 0) - (saveCount.get(a.id) ?? 0) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return { looks: candidates.slice(0, 6).map(({ id, title, photoUrl }) => ({ id, title, photoUrl })) };
  });
