/* A Skintea look page or tip page (stage 3b, 2026-12-16): /looks/$pageId and /tips/$pageId.
 *
 * Shows the page name, the cover of the first shared original (when there is one), "I tried this" (and, on a
 * look, "Guess the products"), the tip results as plain counts, then the posts connected to it in the order
 * pageSections decides. Nothing here is invented: an empty page says so. */
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import BottomNav from "@/components/BottomNav";
import Footer from "@/components/Footer";
import LookTextTile from "@/components/LookTextTile";
import { CAPTION, CARD_BORDER, CRIMSON, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { coverUrl } from "@/lib/postMedia";
import { useLookSocial } from "@/lib/lookSocial";
import { TRIED_RESULTS, countTriedResults, pageSections, type PageKind } from "@/lib/postPages";

type PageRow = { id: string; kind: PageKind; name: string; source_url: string | null };
type PostRow = {
  id: string; title: string | null; username: string | null; kind: string | null; photo_urls: string[] | null;
  link_cover_path: string | null; link_status: string | null; tried_result: string | null; created_at: string;
};

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

function thumbOf(post: PostRow): string | null {
  const photo = (post.photo_urls ?? []).find((url) => typeof url === "string" && url.trim());
  return photo ?? coverUrl(SUPABASE_URL, post.link_cover_path, post.link_status);
}

export default function PostPageView({ pageId, kind }: { pageId: string; kind: PageKind }) {
  const [page, setPage] = React.useState<PageRow | null>(null);
  const [posts, setPosts] = React.useState<PostRow[]>([]);
  const [state, setState] = React.useState<"loading" | "ready" | "missing" | "failed">("loading");

  React.useEffect(() => {
    let alive = true;
    // Not a page id at all: there is nothing to look up.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pageId)) { setState("missing"); return; }
    setState("loading");
    void (async () => {
      const [pageRes, postRes] = await Promise.all([
        (supabase as any).from("post_pages").select("id, kind, name, source_url").eq("id", pageId).eq("kind", kind).maybeSingle(),
        (supabase as any).from("product_posts")
          .select("id, title, username, kind, photo_urls, link_cover_path, link_status, tried_result, created_at")
          .eq("page_id", pageId).order("created_at", { ascending: false }).limit(200),
      ]);
      if (!alive) return;
      if (pageRes.error || postRes.error) { setState("failed"); return; }
      if (!pageRes.data) { setState("missing"); return; }
      setPage(pageRes.data as PageRow);
      setPosts((postRes.data ?? []) as PostRow[]);
      setState("ready");
    })();
    return () => { alive = false; };
  }, [pageId, kind]);

  const ids = React.useMemo(() => posts.map((post) => post.id), [posts]);
  const { counts } = useLookSocial(ids, null);
  const sections = pageSections(kind, posts.map((post) => ({ ...post, createdAt: post.created_at, fires: counts.get(post.id)?.fires ?? null })));
  const tried = countTriedResults(posts.filter((post) => post.kind === "C5T").map((post) => post.tried_result));
  // The sample: the cover of the newest shared original that still has one.
  const sample = posts.filter((post) => post.kind === "quote").map((post) => coverUrl(SUPABASE_URL, post.link_cover_path, post.link_status)).find(Boolean) ?? null;
  const connect = `${kind === "tip" ? "tip" : "look"}:${pageId}`;

  return (
    <div style={{ background: WARM_WHITE, fontFamily: SANS }} className="min-h-screen">
      <main className="mx-auto max-w-[480px] px-4 pb-32 pt-5">
        {state === "loading" && <p style={{ fontSize: 13, color: CAPTION }}>Loading…</p>}
        {state === "failed" && <p style={{ fontSize: 13, color: CAPTION }}>Couldn't load this page. Reload to try again.</p>}
        {state === "missing" && <p style={{ fontSize: 13, color: CAPTION }}>This page doesn't exist.</p>}
        {state === "ready" && page && (
          <>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: CRIMSON }}>{kind === "tip" ? "Tip" : "Look"}</p>
            <h1 style={{ margin: "4px 0 12px", fontFamily: "Georgia, serif", fontSize: 26, fontWeight: 500, color: ESPRESSO, lineHeight: 1.25, overflowWrap: "anywhere" }}>{page.name}</h1>
            {sample && <img src={sample} alt="" style={{ display: "block", width: "100%", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 12, border: CARD_BORDER, marginBottom: 12 }} />}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              <a href={`/tea-products?connect=${connect}&intent=tried`} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 18px", borderRadius: 999, background: CRIMSON, color: WARM_WHITE, fontSize: 14, fontWeight: 500, textDecoration: "none" }}>I tried this</a>
              {kind === "look" && (
                <a href={`/tea-products?connect=${connect}&intent=guess`} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 18px", borderRadius: 999, border: `1px solid ${ESPRESSO}`, color: ESPRESSO, fontSize: 14, fontWeight: 500, textDecoration: "none" }}>Guess the products</a>
              )}
            </div>

            {kind === "tip" && <TriedCountsRow counts={tried} />}

            {sections.length === 0 && <p style={{ fontSize: 13, color: CAPTION }}>No posts here yet.</p>}
            {sections.map((section) => (
              <section key={section.label} aria-label={section.label} style={{ marginBottom: 18 }}>
                <h2 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase", color: CAPTION }}>{section.label}</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4 }}>
                  {section.posts.map((post) => {
                    const thumb = thumbOf(post);
                    return (
                      <Link key={post.id} to="/tea-products/$postId" params={{ postId: post.id }} aria-label={post.title ?? "Post"} style={{ display: "block", aspectRatio: "4 / 5", overflow: "hidden", borderRadius: 6, background: WARM_WHITE }}>
                        {thumb ? <img src={thumb} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <LookTextTile title={post.title} />}
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </>
        )}
      </main>
      <Footer navSpacer />
      <BottomNav />
    </div>
  );
}

/** Plain counts of tried results. Percentages wait until there are enough results. */
export function TriedCountsRow({ counts }: { counts: ReturnType<typeof countTriedResults> }) {
  if (counts.total === 0) return <p style={{ margin: "0 0 16px", fontSize: 13, color: CAPTION }}>No one has said how it worked yet.</p>;
  return (
    <div role="group" aria-label="How it worked" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 16px" }}>
      {TRIED_RESULTS.map((result) => (
        <span key={result} style={{ border: CARD_BORDER, borderRadius: 999, padding: "6px 12px", fontSize: 13, color: ESPRESSO, background: "#fff" }}>
          {result} · {counts[result]}
        </span>
      ))}
    </div>
  );
}
