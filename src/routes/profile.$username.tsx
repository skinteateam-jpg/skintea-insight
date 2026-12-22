import BlockUser from "@/components/BlockUser";
import { ProfileFollow } from "@/components/FollowParts";
import { useBlockedIds } from "@/lib/blocks";
import { useSessionUser } from "@/lib/session";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Flame, Lock, X, User } from "lucide-react";
import BottomNav from "@/components/BottomNav";
import Footer from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { shelfSectionOf } from "@/lib/shelfFromPost";
import PostGrid, { type GridPost } from "@/components/PostGrid";
import { helpfulLabel, helpfulTotal, knowsAbout, recommendedCounts, recommendedLabel, sortAnswers, type ProfileAnswer } from "@/lib/profileAnswers";

type AnswerRow = ProfileAnswer & { postId: string; question: string | null; content: string; productName: string | null };

export const Route = createFileRoute("/profile/$username")({
  component: PublicProfilePage,
  head: ({ params }) => ({
    meta: [
      { title: `@${params.username} — Skintea` },
      { name: "description", content: `Public skin profile of @${params.username} on Skintea.` },
      { property: "og:title", content: `@${params.username} — Skintea` },
      { property: "og:description", content: `What @${params.username} has done — real treatments, real receipts.` },
    ],
  }),
});

const C = {
  bg: "#FFFCF8",
  ink: "#1C0A00",
  crimson: "#A8001C",
  border: "#E8DDD4",
  muted: "#999999",
};

type PublicLog = {
  id: string;
  treatment_name: string;
  clinic_id: string | null;
  clinic_name: string | null;
  cost: string | null;
};

type TeaPost = {
  id: string;
  emoji: string | null;
  bg_color: string | null;
  caption: string | null;
  created_at: string;
  likes_count: number | null;
};
type ShelfItem = {
  id: string;
  category: string;
  product_name: string;
  brand: string | null;
  emoji: string | null;
  is_top_pick: boolean;
  /** 'tossed' is "Tried, not for me"; anything else is "Using". */
  status: string | null;
  is_pr: boolean;
  rebought_at: string | null;
  shade: string | null;
  product_id: string | null;
};
type WishItem = {
  id: string;
  product_name: string;
  brand: string | null;
  category: string | null;
  emoji: string | null;
  affiliate_url: string | null;
  affiliate_store: string | null;
  type: string;
};

function PublicProfilePage() {
  const { userId: viewerId } = useSessionUser();
  const blockedIds = useBlockedIds(viewerId);
  const { username } = Route.useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<{ user_id: string; name: string | null; username: string | null } | null>(null);
  const [logs, setLogs] = useState<PublicLog[]>([]);
  const [isMember, setIsMember] = useState(false);
  const [tab, setTab] = useState<"tea" | "shelf" | "gift">("tea");
  // Stage 6: their Skintea posts as the same grid as the Tea page, and their answers on questions.
  const [gridPosts, setGridPosts] = useState<GridPost[]>([]);
  const [gridState, setGridState] = useState<"loading" | "ready" | "failed">("loading");
  const [postCategories, setPostCategories] = useState<(string | null)[]>([]);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [answerFires, setAnswerFires] = useState<Map<string, number>>(new Map());
  const [answersOpen, setAnswersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<TeaPost[]>([]);
  const [openPost, setOpenPost] = useState<TeaPost | null>(null);
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishItem[]>([]);
  // "missing" = the tea_posts table does not exist yet (posting is not built), "error" = a real failure.
  const [postsError, setPostsError] = useState<false | "missing" | "error">(false);
  const [shelfError, setShelfError] = useState(false);
  const [wishlistError, setWishlistError] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: prof } = await supabase
        .from("profiles")
        // Never the sign-up name: a public profile shows only the username the person chose (2026-09-16).
        .select("user_id,username,avatar_url")
        .eq("username", username)
        .maybeSingle();
      if (!alive) return;
      setProfile(prof as any);
      if (prof) {
        const { data: lg } = await supabase
          .from("treatment_logs")
          .select("id,treatment_name,clinic_id,clinic_name,cost")
          .eq("user_id", (prof as any).user_id)
          .eq("is_public", true)
          .order("created_at", { ascending: false });
        if (alive) setLogs((lg as any[]) ?? []);
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: mem } = await supabase
          .from("members")
          .select("active")
          .eq("user_id", user.id)
          .eq("active", true)
          .maybeSingle();
        if (alive) setIsMember(!!mem);
      }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [username]);

  // Public tabs — fetched after profile is known
  useEffect(() => {
    if (!profile?.user_id) return;
    const uid = profile.user_id;
    let alive = true;
    // Their product posts (already public on the Tea page under their username). Treatment Talk is never read here.
    (async () => {
      setGridState("loading");
      const { data, error } = await (supabase as any).from("product_posts")
        .select("id, kind, title, body, photo_urls, link_cover_path, link_status, link_platform, page:post_pages!product_posts_page_id_fkey(kind)")
        // Only posts published under a name: a post stored without a username stays unattributed (no author on the Tea page),
        // so it is never listed here and its products never count toward "Knows about".
        .eq("user_id", uid).not("username", "is", null).is("hidden_at", null).order("created_at", { ascending: false }).limit(200);
      if (!alive) return;
      if (error) { setGridState("failed"); return; }
      const rows = (data ?? []) as any[];
      setGridPosts(rows.map((row) => ({
        id: row.id, kind: row.kind ?? null, title: row.title ?? null, body: row.body ?? null, photoUrls: row.photo_urls ?? [],
        linkCoverPath: row.link_cover_path ?? null, linkStatus: row.link_status ?? null, linkPlatform: row.link_platform ?? null,
        pageKind: (Array.isArray(row.page) ? row.page[0] : row.page)?.kind ?? null,
      })));
      setGridState("ready");
      if (rows.length) {
        const { data: items } = await supabase.from("product_post_items").select("products!product_id(category)").in("post_id", rows.map((row) => row.id));
        if (alive) setPostCategories(((items ?? []) as any[]).map((item) => (Array.isArray(item.products) ? item.products[0] : item.products)?.category ?? null));
      }
    })();
    // Their answers: top-level comments on question posts. Fire totals only, never who fired.
    (async () => {
      const { data, error } = await (supabase as any).from("product_post_comments")
        .select("id, post_id, content, product_id, verdict, created_at, product_posts!inner(title, kind), products!product_id(name, brand, category)")
        .eq("user_id", uid).is("parent_id", null).eq("product_posts.kind", "D1").order("created_at", { ascending: false }).limit(300);
      if (!alive || error) return;
      const rows: AnswerRow[] = ((data ?? []) as any[]).map((row) => {
        const question = Array.isArray(row.product_posts) ? row.product_posts[0] : row.product_posts;
        const product = Array.isArray(row.products) ? row.products[0] : row.products;
        return {
          id: row.id, postId: row.post_id, content: row.content ?? "", productId: row.product_id ?? null, verdict: row.verdict ?? null,
          category: product?.category ?? null, createdAt: row.created_at, question: question?.title ?? null,
          productName: product ? `${product.brand ? `${product.brand} ` : ""}${product.name ?? ""}`.trim() : null,
        };
      });
      setAnswers(rows);
      if (rows.length) {
        const counts = await (supabase as any).rpc("answer_fire_counts", { p_comment_ids: rows.map((row) => row.id) });
        if (alive && !counts.error) setAnswerFires(new Map(((counts.data ?? []) as { comment_id: string; fire_count: number }[]).map((row) => [row.comment_id, row.fire_count])));
      }
    })();
    (async () => {
      // This is a public page: every shelf query on it is filtered to is_public. There is no fallback query —
      // the previous one retried WITHOUT that filter, so any error on the first query published private items.
      // An error shows an error state and nothing else.
      try {
        const { data, error } = await supabase
          .from("shelf_items" as any)
          .select("id,category,product_name,brand,emoji,is_top_pick,status,is_pr,rebought_at,shade,product_id")
          .eq("user_id", uid)
          .eq("is_public", true)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (alive) { setShelfItems(((data as any[]) ?? []) as ShelfItem[]); setShelfError(false); }
      } catch { if (alive) { setShelfItems([]); setShelfError(true); } }
    })();
    (async () => {
      try {
        const { data, error } = await supabase
          .from("gift_wishlist" as any)
          .select("id,product_name,brand,category,emoji,affiliate_url,affiliate_store,type")
          .eq("user_id", uid)
          .eq("is_public", true)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (alive) { setWishlistItems(((data as any[]) ?? []) as WishItem[]); setWishlistError(false); }
      } catch { if (alive) { setWishlistItems([]); setWishlistError(true); } }
    })();
    return () => { alive = false; };
  }, [profile?.user_id]);

  const helpful = helpfulLabel(helpfulTotal(answerFires, answers.map((answer) => answer.id)));
  const knows = useMemo(() => knowsAbout(answers, postCategories), [answers, postCategories]);
  const recommended = useMemo(() => recommendedCounts(answers), [answers]);
  const sortedAnswers = useMemo(() => sortAnswers(answers, answerFires), [answers, answerFires]);

  // Locked only when there is something behind the lock.
  const locked = !isMember && logs.length > 0;

  // Same two sections as the owner's own shelf (2026-12-13). A section with no public items is not shown here.
  const shelfSections = useMemo(() => {
    const groupByCategory = (rows: ShelfItem[]) => {
      const map = new Map<string, ShelfItem[]>();
      for (const it of rows) {
        const list = map.get(it.category) ?? [];
        list.push(it);
        map.set(it.category, list);
      }
      return Array.from(map.entries());
    };
    return [
      { title: "Using", groups: groupByCategory(shelfItems.filter(i => shelfSectionOf(i.status) === "using")) },
      { title: "Tried, not for me", groups: groupByCategory(shelfItems.filter(i => shelfSectionOf(i.status) === "tried")) },
    ].filter(section => section.groups.length > 0);
  }, [shelfItems]);

  if (loading) {
    return (
      <div style={{ background: C.bg, minHeight: "100vh", display: "grid", placeItems: "center", color: C.ink, fontFamily: "system-ui, -apple-system, sans-serif" }}>Loading…</div>
    );
  }
  if (!profile) {
    return (
      <div style={{ background: C.bg, minHeight: "100vh", display: "grid", placeItems: "center", color: C.ink, fontFamily: "system-ui, -apple-system, sans-serif" }}>Profile not found.</div>
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.ink, fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <header style={{ position: "sticky", top: 0, zIndex: 30, background: "#FFFFFF", borderBottom: `0.5px solid ${C.border}` }}>
        <div style={{ maxWidth: 960, margin: "0 auto", padding: "16px 16px 0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {/* Their profile photo (Settings > Profile photo); without one, a neutral placeholder, never a flower. */}
            <div style={{ width: 64, height: 64, borderRadius: "50%", background: "#F2EEE9", display: "grid", placeItems: "center", flexShrink: 0, overflow: "hidden" }}>
              {(profile as any).avatar_url
                ? <img src={(profile as any).avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                : <User size={26} color={C.muted} aria-hidden />}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>@{profile.username}</div>
              {helpful && (
                <button type="button" onClick={() => setAnswersOpen(true)}
                  style={{ background: "transparent", border: "none", padding: 0, minHeight: 44, cursor: "pointer", fontSize: 13, color: C.ink, textDecoration: "underline", textUnderlineOffset: 3 }}>
                  {helpful}
                </button>
              )}
            </div>
          </div>
          <ProfileFollow me={viewerId} them={profile.user_id} username={profile.username} blocked={blockedIds.has(profile.user_id)} />
          {viewerId && viewerId !== profile.user_id && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <BlockUser me={viewerId} them={profile.user_id} username={profile.username} />
            </div>
          )}
          {knows.length > 0 && (
            <div role="group" aria-label="Knows about" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 10 }}>
              <span style={{ fontSize: 11, color: C.muted }}>Knows about</span>
              {knows.map((category) => (
                <span key={category} style={{ fontSize: 12, color: C.ink, border: `0.5px solid ${C.border}`, borderRadius: 999, padding: "3px 10px", background: "#fff" }}>{category}</span>
              ))}
            </div>
          )}

          {/* WHAT I'VE DONE strip — public, read-only */}
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: C.crimson, marginBottom: 8 }}>What I've Done</div>
            {/* Only lock a section that actually hides something. With no public treatments there is nothing behind
                the blur, so the empty state is shown plainly instead of asking the visitor to unlock nothing. */}
            <div style={{ position: "relative" }}>
              <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 8, filter: locked ? "blur(8px)" : "none", pointerEvents: locked ? "none" : "auto" }}>
                {logs.length === 0 && (
                  <div style={{ fontSize: 12, color: C.muted, padding: "16px 0" }}>No public treatments yet.</div>
                )}
                {logs.map(l => (
                  <div key={l.id}
                    onClick={() => l.clinic_id && navigate({ to: "/clinics/$id", params: { id: l.clinic_id } })}
                    style={{ flexShrink: 0, width: 130, background: "#FFFFFF", border: `0.5px solid ${C.border}`, borderRadius: 10, padding: 10, cursor: l.clinic_id ? "pointer" : "default" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: C.ink, lineHeight: 1.2 }}>{l.treatment_name}</div>
                    {l.clinic_name && <div style={{ fontSize: 11, color: C.crimson, marginTop: 4 }}>{l.clinic_name}</div>}
                    {l.cost && <div style={{ fontSize: 10, color: C.muted, marginTop: 6 }}>{l.cost}</div>}
                  </div>
                ))}
              </div>
              {locked && (
                <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, background: "rgba(255,252,248,0.6)", textAlign: "center", padding: "0 12px" }}>
                  <Lock size={20} color={C.crimson} />
                  {/* No price: there is no paid tier to quote. Nothing here is clickable until membership exists. */}
                  <div style={{ fontSize: 13, fontWeight: 800, color: C.crimson }}>Members only</div>
                  <div style={{ fontSize: 11, color: C.muted }}>Memberships aren't open yet.</div>
                </div>
              )}
            </div>
          </div>

          {/* Tabs: only Tea / Shelf / Gift */}
          <div style={{ display: "flex", marginTop: 16 }}>
            {[
              { id: "tea" as const, icon: "☕", label: "Posts" },
              { id: "shelf" as const, icon: "🧴", label: "My Shelf" },
              { id: "gift" as const, icon: "🎁", label: "Gift Me" },
            ].map(t => {
              const active = tab === t.id;
              return (
                <button key={t.id} onClick={() => setTab(t.id)}
                  style={{ background: "transparent", border: "none", cursor: "pointer", padding: "8px 14px 10px",
                    borderBottom: active ? `2px solid ${C.ink}` : "2px solid transparent",
                    color: active ? C.ink : C.muted, fontFamily: "system-ui, -apple-system, sans-serif" }}>
                  <div style={{ fontSize: 16 }}>{t.icon}</div>
                  <div style={{ fontSize: 10, marginTop: 2, fontWeight: active ? 700 : 500 }}>{t.label}</div>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "20px 16px 80px", fontFamily: "'DM Sans', system-ui, -apple-system, sans-serif" }}>
        {tab === "tea" && (
          // Their product posts as the Tea grid (2026-12-16). Treatment Talk posts are anonymous and never listed here.
          gridState === "failed" ? (
            <div style={{ fontSize: 13, color: C.crimson, textAlign: "center", padding: "32px 12px", fontWeight: 600 }}>Couldn't load posts. Reload the page to try again.</div>
          ) : gridState === "loading" ? (
            <div style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: "32px 12px" }}>Loading…</div>
          ) : gridPosts.length === 0 ? (
            <div style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: "32px 12px" }}>No posts yet.</div>
          ) : (
            blockedIds.has(profile.user_id)
              ? <div style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: "32px 12px" }}>You blocked @{profile.username}. Unblock to see their posts.</div>
              : <PostGrid label="Posts" posts={gridPosts} />
          )
        )}

        {tab === "shelf" && (
          shelfError ? (
            <div style={{ fontSize: 13, color: C.crimson, textAlign: "center", padding: "32px 12px", fontWeight: 600 }}>Couldn't load this shelf. Reload the page to try again.</div>
          ) : shelfItems.length === 0 ? (
            <div style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: "32px 12px" }}>Shelf is empty.</div>
          ) : (
            <div>
              {shelfSections.map((section) => (
              <section key={section.title} aria-label={section.title} style={{ marginTop: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, paddingBottom: 6, borderBottom: `0.5px solid ${C.border}` }}>{section.title}</div>
              {section.groups.map(([cat, items]) => (
                <div key={cat} style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.ink, marginBottom: 10 }}>{cat}</div>
                  <div style={{ display: "flex", gap: 10, overflowX: "auto", margin: "0 -16px", padding: "0 16px 8px" }}>
                    {items.map(p => (
                      <div key={p.id} style={{ flexShrink: 0, width: 120, background: "#FFFFFF", border: `0.5px solid ${C.border}`, borderRadius: 10, overflow: "hidden", position: "relative" }}>
                        {p.is_top_pick && <div style={{ position: "absolute", top: 6, left: 6, background: "#C9A227", color: "#fff", fontSize: 10, fontWeight: 800, padding: "2px 5px", borderRadius: 3, letterSpacing: 0.5 }}>TOP PICK</div>}
                        <div style={{ aspectRatio: "1", background: "#F5F0EB", display: "grid", placeItems: "center", fontSize: 36 }}>{p.emoji ?? ""}</div>
                        <div style={{ padding: 8 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.ink, lineHeight: 1.2, minHeight: 26 }}>{p.product_name}</div>
                          {p.brand && <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>{p.brand}</div>}
                          {p.shade && <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>Shade: {p.shade}</div>}
                          {p.product_id && recommendedLabel(recommended.get(p.product_id)) && (
                            <div style={{ fontSize: 10, color: C.crimson, marginTop: 4, fontWeight: 700 }}>{recommendedLabel(recommended.get(p.product_id))}</div>
                          )}
                          {p.is_pr && (
                            <span style={{ display: "inline-block", marginTop: 4, fontSize: 10, fontWeight: 800, letterSpacing: 0.3, padding: "2px 5px", borderRadius: 3, border: `0.5px solid ${C.border}`, color: C.ink }}>
                              {p.rebought_at ? "PR → Bought it again" : "PR"}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              </section>
              ))}
            </div>
          )
        )}

        {tab === "gift" && (
          <>
            {/* The banner invites the visitor to pick from the wishlist, so it only renders when there is one.
                Share is kept but disabled: nothing shares a wishlist yet. */}
            {wishlistItems.length > 0 && (
              <div style={{ background: C.ink, borderRadius: 12, padding: "12px 14px", marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: C.bg, marginBottom: 3 }}>🎁 Gift this person</div>
                  <div style={{ fontSize: 10, color: "rgba(255,252,248,0.55)", lineHeight: 1.4 }}>Pick something from their wishlist — they'll love it.</div>
                </div>
                <button type="button" disabled title="Sharing this wishlist isn't available yet" style={{ background: "transparent", color: "rgba(255,252,248,0.5)", border: "1px solid rgba(255,252,248,0.3)", borderRadius: 99, padding: "8px 14px", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap", cursor: "not-allowed" }}>Share · not yet</button>
              </div>
            )}
            {wishlistError ? (
              <div style={{ fontSize: 13, color: C.crimson, textAlign: "center", padding: "32px 12px", fontWeight: 600 }}>Couldn't load this wishlist. Reload the page to try again.</div>
            ) : wishlistItems.length === 0 ? (
              <div style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: "32px 12px" }}>Nothing on wishlist yet.</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {wishlistItems.map(item => (
                  <div key={item.id} style={{ background: "#fff", border: `0.5px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
                    <div style={{ height: 75, background: "#FFFCF8", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, borderBottom: `0.5px solid ${C.border}` }}>
                      {item.emoji ?? ""}
                    </div>
                    <div style={{ padding: "7px 8px 8px" }}>
                      {item.category && <div style={{ fontSize: 10, color: C.crimson, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{item.category}</div>}
                      {item.brand && <div style={{ fontSize: 10, color: C.muted }}>{item.brand}</div>}
                      <div style={{ fontSize: 11, fontWeight: 700, color: C.ink, marginBottom: 5 }}>{item.product_name}</div>
                      {/* No link, no button: a black "Buy →" box that cannot be clicked is worse than nothing. */}
                      {item.affiliate_url && (
                        <a href={item.affiliate_url} target="_blank" rel="noopener noreferrer" style={{ display: "block", background: C.ink, color: C.bg, borderRadius: 6, padding: 6, fontSize: 10, fontWeight: 700, textAlign: "center", textDecoration: "none" }}>
                          Buy{item.affiliate_store ? ` → ${item.affiliate_store}` : " →"}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {openPost && (
        <div onClick={() => setOpenPost(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto", background: C.bg, borderRadius: "16px 16px 0 0", padding: "20px 18px 32px", position: "relative", fontFamily: "'DM Sans', system-ui, -apple-system, sans-serif" }}>
            <div style={{ width: 40, height: 4, background: C.border, borderRadius: 999, margin: "0 auto 14px" }} />
            <button onClick={() => setOpenPost(null)}
              style={{ position: "absolute", top: 14, right: 14, width: 30, height: 30, borderRadius: "50%", background: "#fff", border: `1px solid ${C.border}`, display: "grid", placeItems: "center", cursor: "pointer" }}>
              <X size={14} />
            </button>
            <div style={{ aspectRatio: "1", background: openPost.bg_color ?? "#F5F0EB", display: "grid", placeItems: "center", fontSize: 120, borderRadius: 12, marginBottom: 16 }}>{openPost.emoji ?? ""}</div>
            <div style={{ fontSize: 11, color: C.muted }}>
              {new Date(openPost.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </div>
            {openPost.caption && <p style={{ marginTop: 10, fontSize: 14, lineHeight: 1.5, color: C.ink }}>{openPost.caption}</p>}
            {/* An unknown count is not zero, so nothing renders when it is null. */}
            {openPost.likes_count != null && <div style={{ fontSize: 13, color: C.ink, marginTop: 8 }}>♥ {openPost.likes_count}</div>}
          </div>
        </div>
      )}

      {answersOpen && (
        <div onClick={() => setAnswersOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div role="dialog" aria-modal="true" aria-label="Answers" onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 560, maxHeight: "85vh", overflowY: "auto", background: C.bg, borderRadius: "16px 16px 0 0", padding: "16px 16px 32px", position: "relative", fontFamily: "'DM Sans', system-ui, -apple-system, sans-serif" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 18, color: C.ink }}>Answers</div>
              <button type="button" aria-label="Close" onClick={() => setAnswersOpen(false)}
                style={{ width: 44, height: 44, borderRadius: "50%", background: "transparent", border: "none", display: "grid", placeItems: "center", cursor: "pointer" }}>
                <X size={18} />
              </button>
            </div>
            {sortedAnswers.map((answer) => (
              <a key={answer.id} href={`/tea-products/${answer.postId}#comments`}
                style={{ display: "block", padding: "12px 0", borderTop: `0.5px solid ${C.border}`, textDecoration: "none", color: C.ink }}>
                <div style={{ fontSize: 12, color: C.muted }}>Answer to: {answer.question ?? "a question"}</div>
                <div style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{answer.content}</div>
                {answer.productName && <div style={{ fontSize: 12, marginTop: 4 }}>{answer.productName}{answer.verdict ? ` · ${answer.verdict}` : ""}</div>}
                {(answerFires.get(answer.id) ?? 0) > 0 && <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: C.crimson, marginTop: 4 }}><Flame size={14} aria-hidden="true" /> {answerFires.get(answer.id)}</div>}
              </a>
            ))}
          </div>
        </div>
      )}

      <Footer navSpacer />

      <BottomNav />
    </div>
  );
}