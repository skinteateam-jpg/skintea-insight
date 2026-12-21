/* A person page (stage 9, 2026-12-19): /people/$slug. Every look page of one person ("Sabrina Carpenter"), newest
 * first; each tile is the page's top picture (the original first, then the post with most fires) and its occasion.
 * Reached from "See all of <name>'s looks" and from Tea search. Nothing is invented: no looks says so. */
import { readAllPages } from "@/lib/pagedRead";
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import BottomNav from "@/components/BottomNav";
import Footer from "@/components/Footer";
import LookTextTile from "@/components/LookTextTile";
import { CAPTION, CRIMSON, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { coverUrl, gridThumbnail } from "@/lib/postMedia";
import { useLookSocial } from "@/lib/lookSocial";
import { connectionThumbnail } from "@/lib/postPages";
import { lookPageTitle } from "@/lib/lookPage";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
type PageTile = { id: string; name: string; occasion: string | null; createdAt: string };
type PostTile = { id: string; pageId: string; kind: string | null; createdAt: string; picture: string | null };

export default function PersonPageView({ slug }: { slug: string }) {
  const [person, setPerson] = React.useState<{ id: string; name: string } | null>(null);
  const [pages, setPages] = React.useState<PageTile[]>([]);
  const [posts, setPosts] = React.useState<PostTile[]>([]);
  const [state, setState] = React.useState<"loading" | "ready" | "missing" | "failed">("loading");

  React.useEffect(() => {
    let alive = true;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) { setState("missing"); return; }
    setState("loading");
    void (async () => {
      const db = supabase as any;
      const personRes = await db.from("people").select("id, name").eq("slug", slug).maybeSingle();
      if (!alive) return;
      if (personRes.error) { setState("failed"); return; }
      if (!personRes.data) { setState("missing"); return; }
      const pageRes = await db.from("post_pages").select("id, name, occasion, created_at").eq("kind", "look").eq("person_id", personRes.data.id)
        .order("created_at", { ascending: false }).limit(200);
      if (!alive) return;
      if (pageRes.error) { setState("failed"); return; }
      const rows = ((pageRes.data ?? []) as any[]).map((row) => ({ id: row.id, name: row.name, occasion: row.occasion, createdAt: row.created_at }));
      let postRows: PostTile[] = [];
      if (rows.length) {
        const postRes = await readAllPages<any>((from, to) => db.from("product_posts").select("id, page_id, kind, created_at, photo_urls, link_cover_path, link_status")
          .in("page_id", rows.map((row: PageTile) => row.id)).is("hidden_at", null).order("id").range(from, to)).then((r) => ({ data: r.rows, error: r.error }));
        if (!alive) return;
        if (postRes.error) { setState("failed"); return; }
        postRows = ((postRes.data ?? []) as any[]).map((row) => ({
          id: row.id, pageId: row.page_id, kind: row.kind, createdAt: row.created_at,
          picture: gridThumbnail(row.photo_urls, coverUrl(SUPABASE_URL, row.link_cover_path, row.link_status)),
        }));
      }
      setPerson(personRes.data);
      // A look whose posts are all hidden (or gone) is not listed.
      const withPosts = new Set(postRows.map((post) => post.pageId));
      setPages(rows.filter((row: PageTile) => withPosts.has(row.id)));
      setPosts(postRows);
      setState("ready");
    })();
    return () => { alive = false; };
  }, [slug]);

  const ids = React.useMemo(() => posts.map((post) => post.id), [posts]);
  const { counts } = useLookSocial(ids, null);

  return (
    <div style={{ background: WARM_WHITE, fontFamily: SANS }} className="min-h-screen">
      <main className="mx-auto max-w-[480px] px-4 pb-32 pt-5">
        {state === "loading" && <p style={{ fontSize: 13, color: CAPTION }}>Loading…</p>}
        {state === "failed" && <p style={{ fontSize: 13, color: CAPTION }}>Couldn't load this page. Reload to try again.</p>}
        {state === "missing" && <p style={{ fontSize: 13, color: CAPTION }}>This page doesn't exist.</p>}
        {state === "ready" && person && (
          <>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: CRIMSON }}>Looks</p>
            <h1 style={{ margin: "4px 0 4px", fontFamily: "Georgia, serif", fontSize: 26, fontWeight: 500, color: ESPRESSO, lineHeight: 1.25, overflowWrap: "anywhere" }}>{person.name}</h1>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: CAPTION }}>{pages.length} {pages.length === 1 ? "look" : "looks"}</p>
            {pages.length === 0 && <p style={{ fontSize: 13, color: CAPTION }}>No looks here yet.</p>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
              {pages.map((page) => {
                const picture = connectionThumbnail(
                  posts.filter((post) => post.pageId === page.id).map((post) => ({ ...post, fires: counts.get(post.id)?.fires ?? null })), null);
                const label = page.occasion?.trim() || lookPageTitle(null, null, page.name);
                return (
                  <Link key={page.id} to="/looks/$pageId" params={{ pageId: page.id }} style={{ display: "block", textDecoration: "none", color: ESPRESSO }}>
                    <div style={{ aspectRatio: "4 / 5", borderRadius: 10, overflow: "hidden", background: "#F5F0EB" }}>
                      {picture ? <img src={picture} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <LookTextTile title={label} />}
                    </div>
                    <div style={{ fontSize: 13, marginTop: 6, overflowWrap: "anywhere" }}>{label}</div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </main>
      <Footer navSpacer />
      <BottomNav />
    </div>
  );
}
