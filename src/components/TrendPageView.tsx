/* A trend page (stage 7, 2026-12-18): /trends/$slug. The connection line and Tea search land here.
 * The trend name, "Past trend" after 90 days without a post (the page stays), the number of posts, "I tried this"
 * (opens the form with the trend's hashtag), then the posts as the Tea grid, No.1 first by fires, then newest.
 * Trends are made by Skintea; nothing here is invented: a trend with no posts says so. */
import { blocksReadyFor, useBlockedIds } from "@/lib/blocks";
import { useSessionUser } from "@/lib/session";
import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import BottomNav from "@/components/BottomNav";
import Footer from "@/components/Footer";
import PostGrid, { type GridPost } from "@/components/PostGrid";
import { CAPTION, CARD_BORDER, CRIMSON, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { useLookSocial } from "@/lib/lookSocial";
import { isPastTrend, trendHashtag } from "@/lib/trends";

type TrendRow = { id: string; name: string; slug: string; created_at: string };
type PostRow = GridPost & { createdAt: string };

export default function TrendPageView({ slug }: { slug: string }) {
  const [trend, setTrend] = React.useState<TrendRow | null>(null);
  const [posts, setPosts] = React.useState<PostRow[]>([]);
  const [state, setState] = React.useState<"loading" | "ready" | "missing" | "failed">("loading");

  React.useEffect(() => {
    let alive = true;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) { setState("missing"); return; }
    setState("loading");
    void (async () => {
      const db = supabase as any;
      const trendRes = await db.from("trends").select("id, name, slug, created_at").eq("slug", slug).maybeSingle();
      if (!alive) return;
      if (trendRes.error) { setState("failed"); return; }
      if (!trendRes.data) { setState("missing"); return; }
      const links = await db.from("product_post_trends")
        .select("product_posts!inner(id, user_id, kind, title, body, photo_urls, link_cover_path, link_status, link_platform, created_at, hidden_at)").is("product_posts.hidden_at", null)
        .eq("trend_id", trendRes.data.id).limit(500);
      if (!alive) return;
      if (links.error) { setState("failed"); return; }
      setTrend(trendRes.data as TrendRow);
      setPosts(((links.data ?? []) as any[]).map((row) => Array.isArray(row.product_posts) ? row.product_posts[0] : row.product_posts).filter(Boolean).map((row: any) => ({
        id: row.id, userId: row.user_id ?? null, kind: row.kind ?? null, title: row.title ?? null, body: row.body ?? null, photoUrls: row.photo_urls ?? [],
        linkCoverPath: row.link_cover_path ?? null, linkStatus: row.link_status ?? null, linkPlatform: row.link_platform ?? null, createdAt: row.created_at,
      })));
      setState("ready");
    })();
    return () => { alive = false; };
  }, [slug]);

  const { userId: viewerId } = useSessionUser();
  const blockedIds = useBlockedIds(viewerId);
  const shown = React.useMemo(() => posts.filter((post) => !post.userId || !blockedIds.has(post.userId)), [posts, blockedIds]);
  const ids = React.useMemo(() => shown.map((post) => post.id), [shown]);
  const { counts } = useLookSocial(ids, null);
  const ranked = React.useMemo(() => [...shown].sort((a, b) =>
    (counts.get(b.id)?.fires ?? 0) - (counts.get(a.id)?.fires ?? 0) || b.createdAt.localeCompare(a.createdAt)), [shown, counts]);
  const newest = posts.reduce<string | null>((latest, post) => (!latest || post.createdAt > latest ? post.createdAt : latest), null);
  const past = trend ? isPastTrend(newest, trend.created_at) : false;

  return (
    <div style={{ background: WARM_WHITE, fontFamily: SANS }} className="min-h-screen">
      <main className="mx-auto max-w-[480px] px-4 pb-32 pt-5">
        {state === "loading" && <p style={{ fontSize: 13, color: CAPTION }}>Loading…</p>}
        {state === "failed" && <p style={{ fontSize: 13, color: CAPTION }}>Couldn't load this trend. Reload to try again.</p>}
        {state === "missing" && <p style={{ fontSize: 13, color: CAPTION }}>This trend doesn't exist.</p>}
        {state === "ready" && trend && (
          <>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: CRIMSON }}>Trend</p>
            <h1 style={{ margin: "4px 0 6px", fontFamily: "Georgia, serif", fontSize: 26, fontWeight: 500, color: ESPRESSO, lineHeight: 1.25, overflowWrap: "anywhere" }}>{trend.name}</h1>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: CAPTION, marginBottom: 12 }}>
              {past && <span style={{ border: CARD_BORDER, borderRadius: 999, padding: "2px 10px", color: ESPRESSO }}>Past trend</span>}
              {blocksReadyFor(viewerId) && <span>{shown.length} {shown.length === 1 ? "post" : "posts"}</span>}
            </div>
            <div style={{ marginBottom: 16 }}>
              <a href={`/tea-products?tag=${encodeURIComponent(trendHashtag(trend.name))}`} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 18px", borderRadius: 999, background: CRIMSON, color: WARM_WHITE, fontSize: 14, fontWeight: 500, textDecoration: "none" }}>I tried this</a>
            </div>
            {ranked.length === 0
              ? <p style={{ fontSize: 13, color: CAPTION }}>No posts in this trend yet.</p>
              : <PostGrid label={`${trend.name} posts`} posts={ranked} />}
          </>
        )}
      </main>
      <Footer navSpacer />
      <BottomNav />
    </div>
  );
}
