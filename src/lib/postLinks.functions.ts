// Link details for posts. The browser never supplies details or a status: it names a post, the server reads the
// original itself and decides.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { refreshPostLink, resolveLinkUrl } from "./postLinkMeta.server";
import { parsePostLink } from "./postLink";

const input = (data: unknown) => z.object({ postId: z.string().uuid() }).parse(data);

/** Right after posting: the author asks the server to read their post's link. */
export const fetchPostLinkDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const own = await context.supabase.from("product_posts").select("id").eq("id", data.postId).eq("user_id", context.userId).maybeSingle();
    if (own.error || !own.data) return { status: null, hasCover: false };
    const result = await refreshPostLink(data.postId);
    return { status: result.status, hasCover: result.hasCover };
  });

/** A player failed in someone's browser: re-check that post's link on the server, at most once every 10 minutes. */
export const recheckPostLink = createServerFn({ method: "POST" })
  .inputValidator(input)
  .handler(async ({ data }) => {
    const result = await refreshPostLink(data.postId, { minAgeMs: 10 * 60 * 1000 });
    return { status: result.status };
  });

/** Before posting: a short TikTok link becomes the video's own link, so short and full links share one page. */
export const resolvePostLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ url: z.string().url().max(2000) }).parse(data))
  .handler(async ({ data }) => {
    const parsed = parsePostLink(data.url);
    if (parsed.status !== "ok" || parsed.platform !== "tiktok") return { url: data.url };
    const url = await resolveLinkUrl(parsed.url, "tiktok");
    const again = parsePostLink(url);
    return { url: again.status === "ok" && again.platform === "tiktok" ? again.url : parsed.url };
  });
