import { blocksReadyFor, useBlockedIds } from "@/lib/blocks";
import { useSessionUser } from "@/lib/session";
import LookTextTile from "@/components/LookTextTile";
/* One Product Talk post. Reads public.product_posts, which is where posting writes (2026-09-17).
 *
 * The page used to read a module-level localStorage store, so a post only existed on the device
 * that wrote it and the page rendered `helped` / `saved` counters that nothing measured. Both are
 * gone: the row comes from the table, and the card is the same TalkPostCard the feed renders. */
import * as React from "react";
import { postShare } from "@/lib/shareData";
import { shareMeta } from "@/lib/shareMeta";
import { createFileRoute, useParams, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  CAPTION, CARD_BORDER, CRIMSON, ESPRESSO, SANS, WARM_WHITE,
} from "@/components/TalkPostCard";
import { PRODUCT_POST_COLS, ProductPostCard, mapProductPost, type ProductPost } from "./tea-products";
import TalkQuoteBox from "@/components/TalkQuoteBox";
import TalkVoteBlock from "@/components/TalkVoteBlock";
import LookTeaCard, { LOOK_ITEM_COLS, mapLookTeaItem, type LookTeaItem, type LookTeaItemRow } from "@/components/LookTeaCard";
import { useQuotedPosts } from "@/lib/talkQuotes";
import { emptySplit, usePostVotes } from "@/lib/postVotes";
import { profileHref } from "@/lib/talkAuthors";
import { getRelatedLooks, type RelatedLook } from "@/lib/looks.functions";
import LookComments from "@/components/LookComments";
import { shareLook, useLookSocial } from "@/lib/lookSocial";
import { countTriedResults } from "@/lib/postPages";
import { isQuestionPost } from "@/lib/postAnswers";
import PostGrid, { type GridPost } from "@/components/PostGrid";
import ReportPost from "@/components/ReportPost";
import BlockUser from "@/components/BlockUser";
import EditPostSheet from "@/components/EditPostSheet";
import { TriedCountsRow } from "@/components/PostPageView";
import { logPostAction } from "@/lib/postViewLog";

export const Route = createFileRoute("/tea-products/$postId")({
  // Share card (2026-12-20): title, a line and the picture, in the HTML for Instagram, LINE and iMessage.
  loader: ({ params }) => postShare(params.postId),
  head: ({ loaderData }) => ({ meta: shareMeta(loaderData ?? { title: "Tea" }) }),
  component: PostDetailPage,
});

function PostDetailPage() {
  const { postId } = useParams({ from: "/tea-products/$postId" });
  const navigate = useNavigate();
  const [post, setPost] = React.useState<ProductPost | null>(null);
  const [items, setItems] = React.useState<LookTeaItem[]>([]);
  const [editing, setEditing] = React.useState(false);
  const [state, setState] = React.useState<"loading" | "ready" | "missing" | "failed">("loading");
  const [userId, setUserId] = React.useState<string | null>(null);
  const { userId: sessionUserId } = useSessionUser();
  const blockedIds = useBlockedIds(sessionUserId);
  const [rowError, setRowError] = React.useState<string | null>(null);
  const [shareNote, setShareNote] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [relatedLooks, setRelatedLooks] = React.useState<RelatedLook[]>([]);
  // Feed taste (2026-12-26): opening the post, staying 5 seconds, and tapping a product are recorded for the member's own feed.
  const postReady = state === "ready" && post?.id === postId;
  React.useEffect(() => {
    if (!postReady || !sessionUserId || post?.userId === sessionUserId) return;
    logPostAction(sessionUserId, postId, "open");
    const timer = window.setTimeout(() => logPostAction(sessionUserId, postId, "view5s"), 5000);
    return () => window.clearTimeout(timer);
  }, [postReady, sessionUserId, postId, post?.userId]);
  const onProductTap = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement | null)?.closest?.('a[href*="/product-detail/"]')) logPostAction(sessionUserId, postId, "product_tap");
  };
  const visibleRelated = blocksReadyFor(sessionUserId) ? relatedLooks.filter((look) => !look.userId || !blockedIds.has(look.userId)) : [];
  const postIds = React.useMemo(() => post ? [post.id] : [], [post]);
  const { splits, myVotes, vote, error: voteError } = usePostVotes("product", postIds, userId);
  // Quote tea: what this post quotes. Called before any early return, as hooks must be.
  const { quoted, loaded: quotedLoaded } = useQuotedPosts("product", post?.quotedPostId ? [post.quotedPostId] : [], userId);
  // Fire and comment totals, and whether the reader fired this post.
  const { counts: lookCounts, fired: firedIds, toggleFire, setCommentCount } = useLookSocial(postIds, userId);
  const onCommentCount = React.useCallback((count: number) => setCommentCount(postId, count), [postId, setCommentCount]);

  // The feed's comment icon opens this page at #comments.
  React.useEffect(() => {
    if (state === "ready" && window.location.hash === "#comments") {
      document.getElementById("comments")?.scrollIntoView({ block: "start" });
    }
  }, [state]);

  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user?.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUserId(session?.user?.id ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    if (!userId) { setSaved(false); return; }
    (async () => {
      const { data, error } = await (supabase as any).from("saved_posts").select("post_id")
        .eq("user_id", userId).eq("post_id", postId).eq("post_type", "product").maybeSingle();
      if (!cancelled) setSaved(!error && !!data);
    })();
    return () => { cancelled = true; };
  }, [userId, postId]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await (supabase as any)
        .from("product_posts")
        .select(PRODUCT_POST_COLS)
        .eq("id", postId)
        .maybeSingle();
      if (cancelled) return;
      if (error) { console.error("product post fetch failed", error); setState("failed"); return; }
      if (!data) { setState("missing"); return; }
      setPost(mapProductPost(data));
      const itemsRead = await supabase.from("product_post_items").select(LOOK_ITEM_COLS)
        .eq("post_id", postId).order("position");
      if (cancelled) return;
      if (itemsRead.error) {
        console.error("product post items fetch failed", itemsRead.error);
        setItems([]);
      } else {
        setItems(((itemsRead.data ?? []) as LookTeaItemRow[]).map(mapLookTeaItem));
      }
      setState("ready");
    })();
    return () => { cancelled = true; };
  }, [postId]);

  // More looks with these products: other Look Tea posts sharing a product with this one. A failed or empty read
  // leaves the list empty and the section hidden; no tile is ever a stand-in.
  const loadRelatedLooks = useServerFn(getRelatedLooks);
  const isLookTea = post?.postType === "look-tea";
  React.useEffect(() => {
    let cancelled = false;
    setRelatedLooks([]);
    if (!isLookTea) return;
    loadRelatedLooks({ data: { postId } })
      .then((result) => { if (!cancelled) setRelatedLooks(result.looks); })
      .catch((error) => { console.error("related looks fetch failed", error); });
    return () => { cancelled = true; };
  }, [postId, isLookTea, loadRelatedLooks]);

  // Other takes on this look (2026-12-12 design): the other posts on the same look page, most fires first.
  const lookPageId = post?.connection?.to === "look" ? post.connection.id : null;
  const [otherTakes, setOtherTakes] = React.useState<GridPost[]>([]);
  React.useEffect(() => {
    let alive = true;
    setOtherTakes([]);
    if (!lookPageId) return;
    void (async () => {
      const { data, error } = await (supabase as any).from("product_posts")
        .select("id, user_id, kind, title, body, photo_urls, link_cover_path, link_status, link_platform, created_at")
        .eq("page_id", lookPageId).neq("id", postId).is("hidden_at", null).order("created_at", { ascending: false }).limit(30);
      if (!alive || error) return;
      const rows = (data ?? []) as any[];
      if (!rows.length) return;
      const counts = await supabase.rpc("look_post_counts", { p_post_ids: rows.map((row) => row.id) });
      if (!alive) return;
      const fires = new Map<string, number>(((counts.error ? [] : counts.data) ?? []).map((row: { post_id: string; fire_count: number }) => [row.post_id, row.fire_count] as [string, number]));
      rows.sort((a, b) => (fires.get(b.id) ?? 0) - (fires.get(a.id) ?? 0) || String(b.created_at).localeCompare(String(a.created_at)));
      setOtherTakes(rows.slice(0, 9).map((row) => ({
        id: row.id, userId: row.user_id ?? null, kind: row.kind ?? null, title: row.title ?? null, body: row.body ?? null, photoUrls: row.photo_urls ?? [],
        linkCoverPath: row.link_cover_path ?? null, linkStatus: row.link_status ?? null, linkPlatform: row.link_platform ?? null,
        pageKind: "look",
      })));
    })();
    return () => { alive = false; };
  }, [lookPageId, postId]);

  // More <trend> looks (stage 7): other posts in this post's trend, most fires first.
  const [trendMore, setTrendMore] = React.useState<{ name: string; slug: string; posts: GridPost[] } | null>(null);
  React.useEffect(() => {
    let alive = true;
    setTrendMore(null);
    void (async () => {
      const db = supabase as any;
      const own = await db.from("product_post_trends").select("trends(id, name, slug)").eq("post_id", postId).limit(1);
      const trend = own.error ? null : ((own.data ?? [])[0]?.trends ?? null);
      const t = Array.isArray(trend) ? trend[0] : trend;
      if (!alive || !t) return;
      const members = await db.from("product_post_trends")
        .select("product_posts!inner(id, user_id, kind, title, body, photo_urls, link_cover_path, link_status, link_platform, created_at, hidden_at)").is("product_posts.hidden_at", null)
        .eq("trend_id", t.id).neq("post_id", postId).limit(60);
      if (!alive || members.error) return;
      const rows = ((members.data ?? []) as any[]).map((row) => Array.isArray(row.product_posts) ? row.product_posts[0] : row.product_posts).filter(Boolean);
      if (!rows.length) return;
      const counts = await supabase.rpc("look_post_counts", { p_post_ids: rows.map((row: any) => row.id) });
      if (!alive) return;
      const fires = new Map<string, number>(((counts.error ? [] : counts.data) ?? []).map((row: { post_id: string; fire_count: number }) => [row.post_id, row.fire_count] as [string, number]));
      rows.sort((a: any, b: any) => (fires.get(b.id) ?? 0) - (fires.get(a.id) ?? 0) || String(b.created_at).localeCompare(String(a.created_at)));
      setTrendMore({ name: t.name, slug: t.slug, posts: rows.slice(0, 9).map((row: any) => ({
        id: row.id, userId: row.user_id ?? null, kind: row.kind ?? null, title: row.title ?? null, body: row.body ?? null, photoUrls: row.photo_urls ?? [],
        linkCoverPath: row.link_cover_path ?? null, linkStatus: row.link_status ?? null, linkPlatform: row.link_platform ?? null,
      })) });
    })();
    return () => { alive = false; };
  }, [postId]);

  async function toggleSave() {
    if (!userId) { void navigate({ to: "/login" }); return; }
    if (saving) return;
    const wasSaved = saved;
    setSaveError(null);
    setSaving(true);
    setSaved(!wasSaved);
    const result = wasSaved
      ? await (supabase as any).from("saved_posts").delete().eq("user_id", userId).eq("post_id", postId).eq("post_type", "product")
      : await (supabase as any).from("saved_posts").insert({ user_id: userId, post_id: postId, post_type: "product" });
    if (result.error) {
      setSaved(wasSaved);
      setSaveError(result.error.message);
    } else if (!wasSaved) {
      logPostAction(userId, postId, "save");
    }
    setSaving(false);
  }

  function copyLink() {
    const url = `${window.location.origin}/tea-products/${postId}`;
    navigator.clipboard?.writeText(url)
      .then(() => setShareNote("Link copied."))
      .catch(() => setShareNote("Couldn't copy the link."));
    window.setTimeout(() => setShareNote(null), 4000);
  }

  async function deletePost() {
    if (!post || !userId) return;
    if (!window.confirm("Delete this post? It is removed for everyone and cannot be undone.")) return;
    setRowError(null);
    const { error, count } = await (supabase as any)
      .from("product_posts").delete({ count: "exact" }).eq("id", post.id).eq("user_id", userId);
    if (error || count === 0) {
      setRowError(error ? `Couldn't delete: ${error.message}` : "Couldn't delete this post.");
      return;
    }
    void navigate({ to: "/tea-products" });
  }

  const back = (
    <div style={{ display: "flex", alignItems: "center", padding: "8px 12px", background: WARM_WHITE, position: "sticky", top: 0, zIndex: 10 }}>
      <button
        type="button"
        onClick={() => navigate({ to: "/tea-products" })}
        style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", minHeight: 44, padding: "0 8px", fontFamily: SANS }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ESPRESSO} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        <span style={{ fontSize: 15, fontWeight: 500, color: ESPRESSO }}>Tea</span>
      </button>
    </div>
  );

  // A look keeps its comment box fixed to the bottom of the screen, so the page leaves room for it.
  const shell = (inner: React.ReactNode, bottomSpace = 96) => (
    <div style={{ background: WARM_WHITE, fontFamily: SANS, minHeight: "100vh", paddingBottom: bottomSpace }}>
      <div style={{ maxWidth: 480, margin: "0 auto" }}>
        {back}
        <div style={{ padding: "0 16px" }} onClickCapture={onProductTap}>{inner}</div>
      </div>
    </div>
  );

  const notice = (text: string) => (
    <div style={{ background: "#fff", border: CARD_BORDER, borderRadius: 12, padding: 24, textAlign: "center", fontSize: 13, color: CAPTION }}>
      {text}
    </div>
  );

  if (state === "loading") return shell(notice("Loading…"));
  if (state === "failed") return shell(notice("Couldn't load this post. Reload to try again."));
  if (state === "missing" || !post) return shell(notice("This post isn't here. It may have been deleted by its author."));

  const isOwn = !!userId && userId === post.userId;
  const isLook = post.postType === "look-tea" || post.photoUrls.length > 0;
  const quotedBox = post.quotedPostId
    ? <TalkQuoteBox quoted={quoted.get(post.quotedPostId) ?? null} loaded={quotedLoaded} />
    : null;
  const agreementVote = (
    <TalkVoteBlock
      split={splits.get(post.id) ?? emptySplit(post.id)}
      myVote={myVotes.get(post.id) ?? null}
      canVote={!!userId && !isOwn}
      disabledReason={!userId ? "Sign in to vote" : isOwn ? "You can't vote on your own post" : undefined}
      onVote={(value) => vote(post.id, value)}
      onSignIn={() => void navigate({ to: "/login" })}
      error={voteError?.postId === post.id ? voteError.message : null}
    />
  );
  // "Tried this look? Same for me / Not for me" is for a person's own look (B1, B3) only: not on questions, spills,
  // tips, reviews, guesses or someone else's link, whose face is not the poster's (2026-12-20 audit).
  const showVote = post.kind ? post.kind === "B1" || post.kind === "B3" : true;
  const voteBlock = !showVote ? null : isLook ? (
    <>
      <div style={{ marginTop: 12, fontSize: 14, fontWeight: 600, color: ESPRESSO }}>Tried this look?</div>
      {agreementVote}
    </>
  ) : agreementVote;

  const footer = (
    <>
      {isLook && quotedBox}
      {isLook && saveError && <p style={{ fontSize: 13, color: CRIMSON, marginTop: 10 }}>{saveError}</p>}
      {post.product && (
        <button
          type="button"
          onClick={() => navigate({ to: "/product-detail/$id", params: { id: post.product!.id }, search: { from: "post", postId: post.id } })}
          style={{
            width: "100%", marginTop: 12, background: "#fff", border: CARD_BORDER, borderRadius: 12,
            minHeight: 48, fontSize: 13, fontWeight: 500, color: ESPRESSO, cursor: "pointer", fontFamily: SANS,
          }}
        >
          Open {post.product.name}
        </button>
      )}
      {post.hiddenAt && (
        <div role="status" style={{ marginTop: 12, background: "#fff", border: CARD_BORDER, borderRadius: 12, padding: "12px 14px", fontSize: 13, color: CRIMSON, lineHeight: 1.5 }}>
          {isOwn ? "Skintea hid this post after a report. Only you and Skintea can see it." : "This post is hidden. Only its author and Skintea admins can see it."}
        </div>
      )}
      {!isOwn && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", columnGap: 16 }}>
          {!post.hiddenAt && <div style={{ flex: "1 1 auto", minWidth: 0 }}><ReportPost postId={post.id} userId={userId} /></div>}
          {userId && post.authorUsername && <BlockUser me={userId} them={post.userId} username={post.authorUsername} style={{ marginTop: 16 }} />}
        </div>
      )}
      {isOwn && !post.hiddenAt && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          style={{ width: "100%", marginTop: 12, background: "#fff", border: CARD_BORDER, borderRadius: 12, minHeight: 44, fontSize: 13, color: ESPRESSO, cursor: "pointer", fontFamily: SANS }}
        >
          Edit post
        </button>
      )}
      {editing && isOwn && (
        <EditPostSheet
          postId={post.id} title={post.title} body={post.body} hashtags={post.hashtags} items={items}
          allowJustGot={isLook}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); window.location.reload(); }}
        />
      )}
      {isLook && isOwn && (
        <button
          type="button"
          onClick={() => void deletePost()}
          style={{ width: "100%", marginTop: 12, background: "none", border: CARD_BORDER, borderRadius: 12, minHeight: 44, fontSize: 13, color: CRIMSON, cursor: "pointer", fontFamily: SANS }}
        >
          Delete post
        </button>
      )}

      {/* Looks have comments and a share icon of their own (2026-12-13). Other Product Talk posts have no comments
          behind them, and the slot says so rather than showing a box that keeps nothing. */}
      {!isLook && (
        <>
          <div style={{ marginTop: 12, background: "#fff", border: CARD_BORDER, borderRadius: 12, padding: "14px 16px", fontSize: 13, color: CAPTION, lineHeight: 1.5 }}>
            Replies aren't open on Product Talk yet.
          </div>

          <button
            type="button"
            onClick={copyLink}
            style={{
              width: "100%", marginTop: 12, background: ESPRESSO, border: "none", borderRadius: 999,
              minHeight: 48, fontSize: 14, fontWeight: 500, color: WARM_WHITE, cursor: "pointer", fontFamily: SANS,
            }}
          >
            Copy link
          </button>
          {shareNote && <p style={{ fontSize: 13, color: CAPTION, marginTop: 8, textAlign: "center" }}>{shareNote}</p>}
        </>
      )}
    </>
  );

  if (isLook) {
    return shell(
      <>
        {rowError && <p style={{ fontSize: 13, color: CRIMSON, marginBottom: 10 }}>{rowError}</p>}
        <LookTeaCard
          variant="full"
          post={{
            id: post.id,
            user_id: post.userId,
            username: post.authorUsername,
            avatar_url: post.authorAvatarUrl,
            skin_type: post.skinType,
            title: post.title,
            body: post.body,
            loved: post.loved,
            watch_out: post.watchOut,
            photo_urls: post.photoUrls,
            tag: post.tag,
            hashtags: post.hashtags,
            created_at: post.createdAt,
            edited_at: post.editedAt,
            link_url: post.linkUrl,
            link_platform: post.linkPlatform,
            link_owner: post.linkOwner,
            link_author: post.linkAuthor,
            link_title: post.linkTitle,
            link_cover_path: post.linkCoverPath,
            link_status: post.linkStatus,
            connection: post.connection,
            kind: post.kind,
          }}
          items={items}
          authorHref={post.authorUsername ? profileHref(post.authorUsername) : null}
          saved={saved}
          onSave={() => void toggleSave()}
          voteBlock={voteBlock}
          social={{
            fireCount: lookCounts.get(post.id)?.fires ?? null,
            fired: firedIds.has(post.id),
            onFire: () => { if (!userId) { void navigate({ to: "/login" }); return; } void toggleFire(post.id); },
            commentCount: lookCounts.get(post.id)?.comments ?? null,
            onComments: () => document.getElementById("comments")?.scrollIntoView({ behavior: "smooth", block: "start" }),
            onShare: () => void shareLook(post.id, post.title),
          }}
          footer={footer}
        />
        {post.kind === "C5" && <TipResults postId={post.id} />}
        <LookComments postId={post.id} postOwnerId={post.userId} userId={userId} onCount={onCommentCount} isQuestion={isQuestionPost(post.kind)} />
        {otherTakes.length > 0 && lookPageId && (
          <section aria-label="Other takes on this look" style={{ marginTop: 28 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, margin: "0 0 10px" }}>
              <Link to="/looks/$pageId" params={{ pageId: lookPageId }} style={{ color: ESPRESSO, textDecoration: "none" }}>Other takes on this look ›</Link>
            </h2>
            <PostGrid label="Other takes on this look" posts={otherTakes} />
          </section>
        )}
        {trendMore && (
          <section aria-label={`More ${trendMore.name} looks`} style={{ marginTop: 28 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, margin: "0 0 10px" }}>
              <Link to="/trends/$slug" params={{ slug: trendMore.slug }} style={{ color: ESPRESSO, textDecoration: "none" }}>More {trendMore.name} looks ›</Link>
            </h2>
            <PostGrid label={`More ${trendMore.name} looks`} posts={trendMore.posts} />
          </section>
        )}
        {visibleRelated.length > 0 && (
          <section aria-label="More looks with these products" style={{ marginTop: 28 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, margin: "0 0 10px" }}>More looks with these products</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
              {visibleRelated.map((look) => (
                <Link
                  key={look.id}
                  to="/tea-products/$postId"
                  params={{ postId: look.id }}
                  aria-label={look.title ? `Open look: ${look.title}` : "Open look"}
                  style={{ display: "block", aspectRatio: "4 / 5", borderRadius: 8, overflow: "hidden", border: look.photoUrl ? CARD_BORDER : "none", background: "#fff" }}
                >
                  {look.photoUrl ? <img src={look.photoUrl} alt={look.title ?? ""} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <LookTextTile title={look.title} />}
                </Link>
              ))}
            </div>
          </section>
        )}
      </>,
      176,
    );
  }

  return shell(
    <>
      {rowError && <p style={{ fontSize: 13, color: CRIMSON, marginBottom: 10 }}>{rowError}</p>}
      <ProductPostCard
        post={post}
        items={items}
        isOwn={isOwn}
        onDelete={isOwn ? () => void deletePost() : undefined}
        quotedBox={quotedBox}
        voteBlock={voteBlock}
        saved={saved}
        onSave={() => void toggleSave()}
        saveError={saveError}
      />
      {footer}
    </>
  );
}

/** Stage 3b: an own tip post is its own tip page. Plain counts of "tried it" results and the way to add one. */
function TipResults({ postId }: { postId: string }) {
  const { userId: sessionUserId } = useSessionUser();
  const [results, setResults] = React.useState<(string | null)[] | null>(null);
  React.useEffect(() => {
    let alive = true;
    void (async () => {
      const { data, error } = await (supabase as any).from("product_posts").select("tried_result").eq("tried_post_id", postId).limit(1000);
      if (alive) setResults(error ? null : ((data ?? []) as { tried_result: string | null }[]).map((row) => row.tried_result));
    })();
    return () => { alive = false; };
  }, [postId]);
  return (
    <section aria-label="Tried this tip" style={{ margin: "16px 0" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase", color: CAPTION }}>Tried it</h2>
        <a href={`/tea-products?connect=tippost:${postId}&intent=tried`} onClick={() => logPostAction(sessionUserId, postId, "tried")} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 16px", borderRadius: 999, background: CRIMSON, color: WARM_WHITE, fontSize: 14, fontWeight: 500, textDecoration: "none" }}>I tried this</a>
      </div>
      {results && <TriedCountsRow counts={countTriedResults(results)} />}
    </section>
  );
}
