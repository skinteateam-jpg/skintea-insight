/* A Skintea look page or tip page (stage 3b, 2026-12-16): /looks/$pageId and /tips/$pageId.
 *
 * Shows the page name, the cover of the first shared original (when there is one), "I tried this" (and, on a
 * look, "Guess the products"), the tip results as plain counts, then the posts connected to it in the order
 * pageSections decides. Nothing here is invented: an empty page says so. */
import { blocksReadyFor, useBlockedIds } from "@/lib/blocks";
import { useSessionUser } from "@/lib/session";
import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import BottomNav from "@/components/BottomNav";
import Footer from "@/components/Footer";
import PostGrid from "@/components/PostGrid";
import { CAPTION, CARD_BORDER, CRIMSON, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { coverUrl } from "@/lib/postMedia";
import { useLookSocial } from "@/lib/lookSocial";
import LookPageTop from "@/components/LookPageTop";
import { lookPageTitle } from "@/lib/lookPage";
import { GUESSES_ONLY_NOTE, TRIED_RESULTS, countTriedResults, onlyGuesses, pageSections, type PageKind } from "@/lib/postPages";

type PageRow = { id: string; kind: PageKind; name: string; source_url: string | null; occasion: string | null; person: { name: string; slug: string } | null };
type PostRow = {
  id: string; title: string | null; body: string | null; username: string | null; kind: string | null; photo_urls: string[] | null; link_platform: string | null;
  link_cover_path: string | null; link_status: string | null; tried_result: string | null; created_at: string;
  link_url: string | null; link_owner: string | null; link_author: string | null; link_title: string | null; credits: unknown;
};

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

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
        (supabase as any).from("post_pages").select("id, kind, name, source_url, occasion, person:people!post_pages_person_id_fkey(name, slug)").eq("id", pageId).eq("kind", kind).maybeSingle(),
        (supabase as any).from("product_posts")
          .select("id, user_id, title, body, username, kind, photo_urls, link_platform, link_cover_path, link_status, tried_result, created_at, link_url, link_owner, link_author, link_title, credits")
          .eq("page_id", pageId).is("hidden_at", null).order("created_at", { ascending: false }).limit(200),
      ]);
      if (!alive) return;
      if (pageRes.error || postRes.error) { setState("failed"); return; }
      if (!pageRes.data) { setState("missing"); return; }
      const raw = pageRes.data as any;
      setPage({ ...raw, person: (Array.isArray(raw.person) ? raw.person[0] : raw.person) ?? null } as PageRow);
      setPosts((postRes.data ?? []) as PostRow[]);
      setState("ready");
    })();
    return () => { alive = false; };
  }, [pageId, kind]);

  const ids = React.useMemo(() => posts.map((post) => post.id), [posts]);
  const { counts } = useLookSocial(ids, null);
  const { userId: viewerId } = useSessionUser();
  const blockedIds = useBlockedIds(viewerId);
  // Blocks (2026-12-21): every part of the page uses only posts by people the viewer has not blocked.
  const visiblePosts = posts.filter((post: any) => !post.user_id || !blockedIds.has(post.user_id));
  const sections = pageSections(kind, visiblePosts.map((post) => ({ ...post, createdAt: post.created_at, fires: counts.get(post.id)?.fires ?? null })));
  const tried = countTriedResults(visiblePosts.filter((post) => post.kind === "C5T").map((post) => post.tried_result));
  // The sample: the cover of the newest shared original that still has one.
  const sample = visiblePosts.filter((post) => post.kind === "quote").map((post) => coverUrl(SUPABASE_URL, post.link_cover_path, post.link_status)).find(Boolean) ?? null;
  const connect = `${kind === "tip" ? "tip" : "look"}:${pageId}`;

  return (
    <div style={{ background: WARM_WHITE, fontFamily: SANS }} className="min-h-screen">
      <main className="mx-auto max-w-[480px] px-4 pb-32 pt-5">
        {(state === "loading" || (state === "ready" && !blocksReadyFor(viewerId))) && <p style={{ fontSize: 13, color: CAPTION }}>Loading…</p>}
        {state === "failed" && <p style={{ fontSize: 13, color: CAPTION }}>Couldn't load this page. Reload to try again.</p>}
        {state === "missing" && <p style={{ fontSize: 13, color: CAPTION }}>This page doesn't exist.</p>}
        {state === "ready" && page && blocksReadyFor(viewerId) && (
          <>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: CRIMSON }}>{kind === "tip" ? "Tip" : "Look"}</p>
            <h1 style={{ margin: "4px 0 12px", fontFamily: "Georgia, serif", fontSize: 26, fontWeight: 500, color: ESPRESSO, lineHeight: 1.25, overflowWrap: "anywhere" }}>{kind === "look" ? lookPageTitle(page.person?.name, page.occasion, page.name) : page.name}</h1>
            {kind === "look" && (
              <LookPageTop page={{ id: page.id, name: page.name, source_url: page.source_url, occasion: page.occasion, person: page.person }} posts={visiblePosts} />
            )}
            {kind === "tip" && sample && <img src={sample} alt="" style={{ display: "block", width: "100%", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 12, border: CARD_BORDER, marginBottom: 12 }} />}

            {kind === "tip" && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              <a href={`/tea-products?connect=${connect}&intent=tried`} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 18px", borderRadius: 999, background: CRIMSON, color: WARM_WHITE, fontSize: 14, fontWeight: 500, textDecoration: "none" }}>I tried this</a>
            </div>}

            {kind === "tip" && <TriedCountsRow counts={tried} />}
            {kind === "look" && onlyGuesses(visiblePosts) && (
              <p style={{ margin: "0 0 14px", fontSize: 13, color: CAPTION }}>{GUESSES_ONLY_NOTE}</p>
            )}

            {sections.length === 0 && <p style={{ fontSize: 13, color: CAPTION }}>No posts here yet.</p>}
            {sections.map((section) => (
              <section key={section.label} aria-label={section.label} style={{ marginBottom: 18 }}>
                <h2 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase", color: CAPTION }}>{section.label}</h2>
                <PostGrid
                  label={section.label}
                  posts={section.posts.map((post) => ({
                    id: post.id, userId: (post as any).user_id ?? null, kind: post.kind, title: post.title, body: post.body, photoUrls: post.photo_urls,
                    linkCoverPath: post.link_cover_path, linkStatus: post.link_status, linkPlatform: post.link_platform,
                    pageKind: page.kind,
                  }))}
                />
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
