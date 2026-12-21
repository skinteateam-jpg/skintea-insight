import { coverUrl, gridThumbnail } from "@/lib/postMedia";
import { readAllPages } from "@/lib/pagedRead";
import { connectionThumbnail } from "@/lib/postPages";
import { lookPageTitle } from "@/lib/lookPage";
import LookTextTile from "@/components/LookTextTile";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Pencil, Plus, Lock, Star, X, Bookmark, Link2, Download, Heart, ArrowRight, User } from "lucide-react";
import BottomNav from "@/components/BottomNav";
import AppFrame from "@/components/AppFrame";
import { ClinicImage } from "@/components/ClinicImage";
import { displayImages, useCategoryImages } from "@/lib/clinicPhotos";
import { supabase } from "@/integrations/supabase/client";
import { fetchSavedPosts, fetchUserPosts, USER_POST_LABEL, type UserPost } from "@/lib/userPosts";
import PostGrid, { type GridPost } from "@/components/PostGrid";
import { recommendedCounts, recommendedLabel } from "@/lib/profileAnswers";
import { useNavigate } from "@tanstack/react-router";
import { shelfSectionOf } from "@/lib/shelfFromPost";

export const Route = createFileRoute("/skin-profile")({
  component: SkinProfilePage,
  head: () => ({
    meta: [
      { title: "Skin Profile — Skintea" },
      { name: "description", content: "Public shelf, private skin chart. Track products, treatments, and skin score over time." },
      { property: "og:title", content: "Skin Profile — Skintea" },
      { property: "og:description", content: "Track products, treatments, and your skin score over time." },
    ],
  }),
});

// ---------- Theme ----------
const C = {
  bg: "#FAFAF8",
  surface: "#FFFFFF",
  border: "#F0EEE8",
  borderStrong: "#E2DED6",
  ink: "#1C0A00",
  textMid: "#5C4033",
  textLight: "#9A8978",
  good: "#0F7A4A",
  goodBg: "#E8F5EE",
  warn: "#B8860B",
  warnBg: "#FBF3DC",
  bad: "#A8001C",
  badBg: "#FCE8EC",
  gold: "#C9A227",
};

// ---------- Skin-type personas ----------
// These are the site's real skin-type labels (the same ones the quiz and the product pages use), not sample data.
// A persona is only ever shown for a skin type the user actually has on record: see `resolvePersona` below, which
// returns null when the skin type is unknown. Never default to a persona.
type SkinType = "Oily" | "Dry" | "Combination" | "Sensitive" | "Normal";
type Persona = { name: string; emoji: string; color: string; bg: string };
const PERSONAS: Record<SkinType, Persona> = {
  Oily:        { name: "The Butter Girl",        emoji: "🧈", color: "#A8001C", bg: "#FFF5F5" },
  Dry:         { name: "The Peach",              emoji: "🍑", color: "#B5651D", bg: "#FBEDDC" },
  Combination: { name: "The Everything Bagel",   emoji: "🥯", color: "#6B3FA0", bg: "#EFE5F7" },
  Sensitive:   { name: "The Glass of Milk",      emoji: "🥛", color: "#C2185B", bg: "#FCE4EC" },
  Normal:      { name: "The Cracker",            emoji: "🫙", color: "#2E7D32", bg: "#E6F4EA" },
};

// The only way a persona is chosen. Unknown / unrecognised skin type → null → no persona renders.
function resolvePersona(skinTypeLabel: unknown): Persona | null {
  if (typeof skinTypeLabel !== "string") return null;
  const key = (skinTypeLabel.charAt(0).toUpperCase() + skinTypeLabel.slice(1).toLowerCase()) as SkinType;
  return Object.prototype.hasOwnProperty.call(PERSONAS, key) ? PERSONAS[key] : null;
}

export type UserProfile = { name: string | null; username: string | null; avatar_url: string | null };

type Match = "good" | "warn" | "bad";
// A match verdict is the user's own judgement of a product. It is only ever shown when they recorded one —
// there is no default verdict, so an untouched item carries none.
function isMatch(v: unknown): v is Match {
  return v === "good" || v === "warn" || v === "bad";
}
const matchStyle = (m: Match) =>
  m === "good"
    ? { bg: C.goodBg, color: C.good, label: "✓ Fits you" }
    : m === "warn"
    ? { bg: C.warnBg, color: C.warn, label: "△ Check" }
    : { bg: C.badBg, color: C.bad, label: "✕ Avoid" };

// ---------- Live data types ----------
export type TopPick = { id: string; name: string; brand: string | null; image_url: string | null; is_top_pick: boolean };
// The user's own posts from product_posts, posts and surgery_posts (src/lib/userPosts.ts). There is no tea_posts table.
export type Post = UserPost;
export type ShelfItem = {
  id: string;
  product_id: string | null;
  category: string;
  product_name: string;
  brand: string | null;
  emoji: string | null;
  match: Match | null;
  is_top_pick: boolean;
  image_url: string | null;
  /** 'tossed' is the "Tried, not for me" section; anything else (null included) is "Using". */
  status: string | null;
  is_public: boolean;
  is_pr: boolean;
  rebought_at: string | null;
  shade: string | null;
};
export type SavedProductRow = {
  id: string;
  product_id: string;
  products: {
    id: string;
    name: string;
    brand: string | null;
    category: string | null;
    subcategory: string | null;
    image_url: string | null;
  } | null;
};
export type GiftItem = {
  id: string;
  product_id: string | null;
  product_name: string;
  brand: string | null;
  category: string | null;
  emoji: string | null;
  affiliate_url: string | null;
  affiliate_store: string | null;
  type: "skincare" | "makeup";
  image_url: string | null;
};
const SAVED_FILTERS = ["Recently Saved", "Cleanser", "Toner", "Serum", "Moisturizer", "SPF", "Makeup"];

const TREAT_FILTERS = ["All", "Injection", "Light Therapy", "Facial", "Surgery", "Laser"];

// ---------- Page ----------
type Tab = "tea" | "shelf" | "gift" | "saved" | "chart";

export type TLog = {
  id: string;
  treatment_id: string | null;
  treatment_slug: string | null;
  treatment_name: string;
  category: string | null;
  clinic_id: string | null;
  clinic_name: string | null;
  cost: string | null;
  date: string | null;
  rating: number | null;
  notes: string | null;
  fixed: string[];
  working: string[];
  is_public: boolean;
  emoji: string | null;
};

function SkinProfilePage() {
  const [tab, setTab] = useState<Tab>("tea");
  const [quizResult, setQuizResult] = useState<any>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [logs, setLogs] = useState<TLog[]>([]);
  const [editLog, setEditLog] = useState<TLog | "new" | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Live data
  const [topPicks, setTopPicks] = useState<TopPick[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([]);
  const [loadingTopPicks, setLoadingTopPicks] = useState(true);
  const [topPicksError, setTopPicksError] = useState(false);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [postsError, setPostsError] = useState(false);
  const [loadingShelf, setLoadingShelf] = useState(true);
  const [shelfError, setShelfError] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("skintea.quizResult");
      if (raw) setQuizResult(JSON.parse(raw));
    } catch {}

    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });

    return () => { subscription.unsubscribe(); };
  }, []);

  // Top picks (global) — load once
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // Only genuinely flagged products. There is no fallback: if this query fails the section shows an error,
        // it never substitutes other products (they would be badged "TOP PICK" without being one).
        const { data, error } = await supabase
          .from("products" as any)
          .select("id,name,brand,image_url,is_top_pick")
          .eq("is_top_pick", true)
          .limit(3);
        if (error) throw error;
        if (alive) { setTopPicks(((data as any[]) ?? []) as TopPick[]); setTopPicksError(false); }
      } catch {
        if (alive) { setTopPicks([]); setTopPicksError(true); }
      } finally {
        if (alive) setLoadingTopPicks(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  // User-scoped: posts + shelf
  useEffect(() => {
    if (!userId) {
      setPosts([]); setShelfItems([]); setProfile(null);
      setLoadingPosts(false); setLoadingShelf(false);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("profiles" as any)
          .select("username,avatar_url")
          // profiles is keyed by user_id (profiles.id is its own primary key and never equals the auth uid)
          .eq("user_id", userId)
          .maybeSingle();
        // profiles.name is not readable through the API (2026-09-16); the signed-in user's own name comes from their own
        // auth record, which only they can read.
        const { data: auth } = await supabase.auth.getUser();
        const ownName = (auth.user?.user_metadata?.name ?? auth.user?.user_metadata?.full_name ?? null) as string | null;
        if (alive) setProfile((data ? { ...(data as any), name: ownName } : { username: null, avatar_url: null, name: ownName }) as UserProfile);
      } catch { if (alive) setProfile(null); }
    })();
    (async () => {
      try {
        const { posts: rows, error } = await fetchUserPosts(userId);
        if (alive) { setPosts(rows); setPostsError(error); }
      } catch {
        if (alive) { setPosts([]); setPostsError(true); }
      }
      finally { if (alive) setLoadingPosts(false); }
    })();
    (async () => {
      try {
        const { data, error } = await supabase
          .from("shelf_items" as any)
          .select("id,product_id,category,product_name,brand,emoji,match,is_top_pick,image_url,status,is_public,is_pr,rebought_at,shade")
          .eq("user_id", userId)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (alive) { setShelfItems(((data as any[]) ?? []) as ShelfItem[]); setShelfError(false); }
      } catch { if (alive) { setShelfItems([]); setShelfError(true); } }
      finally { if (alive) setLoadingShelf(false); }
    })();
    return () => { alive = false; };
  }, [userId]);

  const reloadLogs = async () => {
    if (!userId) return;
    const { data } = await supabase
      .from("treatment_logs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    const rows = ((data as any[]) ?? []) as TLog[];
    setLogs(rows);
    // Backfill missing treatment_slug — by treatment_id when present, otherwise by name
    const slugless = rows.filter(l => !l.treatment_slug);
    if (slugless.length > 0) {
      const idMap: Record<string, { id: string; slug: string }> = {};
      const nameMap: Record<string, { id: string; slug: string }> = {};
      const ids = Array.from(new Set(slugless.map(l => l.treatment_id).filter(Boolean) as string[]));
      const names = Array.from(new Set(slugless.filter(l => !l.treatment_id && l.treatment_name).map(l => l.treatment_name)));
      if (ids.length > 0) {
        const { data } = await supabase.from("treatments").select("id,name,slug").in("id", ids).eq("active", true);
        (data as any[] | null)?.forEach(t => { if (t.slug) idMap[t.id] = { id: t.id, slug: t.slug }; });
      }
      if (names.length > 0) {
        const { data } = await supabase.from("treatments").select("id,name,slug").in("name", names).eq("active", true);
        (data as any[] | null)?.forEach(t => { if (t.slug) nameMap[t.name.toLowerCase()] = { id: t.id, slug: t.slug }; });
      }
      const resolve = (l: TLog) => {
        if (l.treatment_id && idMap[l.treatment_id]) return idMap[l.treatment_id];
        if (!l.treatment_id && l.treatment_name && nameMap[l.treatment_name.toLowerCase()]) return nameMap[l.treatment_name.toLowerCase()];
        return null;
      };
      for (const l of slugless) {
        const r = resolve(l);
        if (r) {
          supabase.from("treatment_logs")
            .update({ treatment_slug: r.slug, treatment_id: r.id })
            .eq("id", l.id)
            .then(() => {});
        }
      }
      setLogs(prev => prev.map(l => {
        const r = resolve(l);
        return r ? { ...l, treatment_slug: r.slug, treatment_id: r.id } : l;
      }));
    }
  };
  useEffect(() => { reloadLogs(); }, [userId]);

  const togglePublic = async (id: string, next: boolean) => {
    setLogs(ls => ls.map(l => l.id === id ? { ...l, is_public: next } : l));
    await supabase.from("treatment_logs").update({ is_public: next }).eq("id", id);
  };

  const openAddLog = () => setEditLog("new");
  const openChartTab = () => setTab("chart");

  // No persona unless the user's skin type is actually on record (the quiz writes it). Unknown → null.
  const persona = resolvePersona(quizResult?.skinTypeLabel);

  return (
    <AppFrame>
    <div style={{ background: C.bg, minHeight: "100vh", color: C.ink, fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <Header
        persona={persona}
        userId={userId}
        profile={profile}
        tab={tab}
        setTab={setTab}
        logs={logs}
        onTogglePublic={togglePublic}
        onAddLog={openAddLog}
      />
      {/* Signed out: only the sign-in prompt in the header renders. Every private section below belongs to an account. */}
      {userId && (
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "20px 16px 80px" }}>
        {tab === "tea" && <TeaTab userId={userId} posts={posts} topPicks={topPicks} loadingPosts={loadingPosts} loadingTopPicks={loadingTopPicks} topPicksError={topPicksError} postsError={postsError} />}
        {tab === "shelf" && <ShelfTab shelfItems={shelfItems} setShelfItems={setShelfItems} loadingShelf={loadingShelf} shelfError={shelfError} userId={userId} onShelfAdded={(it) => setShelfItems(prev => [it, ...prev])} />}
        {tab === "gift" && <GiftMeTab quizResult={quizResult} userId={userId} />}
        {tab === "saved" && <SavedTab userId={userId} />}
        {tab === "chart" && <ChartTab logs={logs} onAdd={openAddLog} onEdit={(l) => setEditLog(l)} />}
      </main>
      )}
      {editLog && (
        userId ? (
          <TreatmentLogSheet
            userId={userId}
            initial={editLog === "new" ? null : editLog}
            onClose={() => setEditLog(null)}
            onSaved={() => { setEditLog(null); reloadLogs(); }}
          />
        ) : (
          <Sheet onClose={() => setEditLog(null)}>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#1C0A00", marginBottom: 8 }}>Sign in to log a treatment</div>
            <div style={{ fontSize: 13, color: "#5C4033", lineHeight: 1.5 }}>You need an account to track treatments privately.</div>
            <Link to="/login" style={{ display: "block", marginTop: 16, textAlign: "center", background: "#A8001C", color: "#FFFCF8", borderRadius: 8, padding: 13, fontSize: 14, fontWeight: 800, textDecoration: "none" }}>Sign in</Link>
          </Sheet>
        )
      )}
      <BottomNav />
    </div>
  </AppFrame>
  );
}

// ---------- Header ----------
function Header({ persona, tab, setTab, logs, onTogglePublic, onAddLog, userId, profile }: {
  persona: Persona | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  logs: TLog[];
  onTogglePublic: (id: string, next: boolean) => void;
  onAddLog: () => void;
  userId: string | null;
  profile: UserProfile | null;
}) {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError(null);
    const { error } = await supabase.auth.signOut();
    if (error) {
      setSigningOut(false);
      setSignOutError(`Could not sign out: ${error.message}`);
      return;
    }
    navigate({ to: "/" }).catch(() => {});
  };
  const tabs: Array<{ id: Tab; icon: string; label: string; private?: boolean }> = [
    { id: "tea", icon: "☕", label: "Posts" },
    { id: "shelf", icon: "🧴", label: "My Shelf" },
    { id: "gift", icon: "🎁", label: "Gift Me" },
    { id: "saved", icon: "🔖", label: "Saved", private: true },
    { id: "chart", icon: "📋", label: "Skin Chart", private: true },
  ];
  return (
    <header style={{ position: "sticky", top: 0, zIndex: 30, background: C.surface, borderBottom: `1px solid ${C.border}` }}>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: userId ? "16px 16px 0" : "16px 16px 16px" }}>
        {!userId ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Sign in to see your skin profile</div>
              <div style={{ fontSize: 12, color: C.textLight, marginTop: 2 }}>Your treatment log and saved products stay private to you. Shelf and Gift Me items can be shown on your public profile.</div>
            </div>
            <Link to="/login" style={{ background: C.ink, color: "#fff", borderRadius: 8, padding: "9px 16px", fontSize: 12, fontWeight: 700, textDecoration: "none", flexShrink: 0 }}>Sign in</Link>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 64, height: 64, borderRadius: "50%", background: persona ? persona.bg : "#F2EEE9", display: "grid", placeItems: "center", fontSize: 30, flexShrink: 0, overflow: "hidden" }}>
              {profile?.avatar_url
                ? <img src={profile.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                : persona
                  ? persona.emoji
                  : <User size={26} color={C.textLight} aria-hidden />}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {(profile?.username || profile?.name) && (
                  <span style={{ fontWeight: 700, fontSize: 16 }}>
                    {profile?.username ? `@${profile.username}` : profile?.name}
                  </span>
                )}
                {persona ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", borderRadius: 999, background: persona.bg, color: persona.color, fontWeight: 700, fontSize: 12 }}>
                    <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic", fontWeight: 700 }}>{persona.name}</span> {persona.emoji}
                  </span>
                ) : (
                  <Link to="/quiz" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", borderRadius: 999, background: C.surface, border: `1px solid ${C.borderStrong}`, color: C.textMid, fontWeight: 700, fontSize: 12, textDecoration: "none" }}>
                    Take the skin quiz to get your skin type
                  </Link>
                )}
              </div>
              {userId && profile && !profile.username && <UsernameSetter userId={userId} />}
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              disabled
              title="Editing your profile isn't available yet"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 8, background: C.surface, color: C.textLight, fontSize: 12, fontWeight: 600, border: `1px solid ${C.border}`, cursor: "not-allowed", flexShrink: 0 }}>
              <Pencil size={12} /> Edit · not yet
            </button>
            <button
              type="button"
              onClick={() => { void handleSignOut(); }}
              disabled={signingOut}
              style={{ background: "none", border: "none", padding: 0, color: C.textMid, fontSize: 12, fontWeight: 600, textDecoration: "underline", cursor: signingOut ? "default" : "pointer" }}>
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
            {signOutError && <div role="alert" style={{ fontSize: 11, color: C.bad, maxWidth: 180, textAlign: "right" }}>{signOutError}</div>}
            {userId && <ProfileSettings userId={userId} />}
            </div>
          </div>
        )}

        {/* WHAT I'VE DONE strip — an account's own treatment log, so it only renders when signed in. */}
        {userId && <WhatIveDoneStrip logs={logs} onTogglePublic={onTogglePublic} onAdd={onAddLog} />}

        {userId && (
        <div style={{ overflowX: "auto", scrollbarWidth: "none", margin: "16px -16px 0", padding: "0 16px" }}>
          <div style={{ display: "flex", width: "max-content" }}>
            {tabs.map(t => {
              const active = tab === t.id;
              return (
                <button key={t.id} onClick={() => setTab(t.id)}
                  style={{ background: "transparent", border: "none", cursor: "pointer", padding: "8px 14px 10px",
                    borderBottom: active ? "2px solid #1C0A00" : "2px solid transparent",
                    color: active ? "#1C0A00" : "#999", whiteSpace: "nowrap", textAlign: "center" }}>
                  <div style={{ fontSize: 16, lineHeight: 1, marginBottom: 2 }}>{t.icon}</div>
                  <div style={{ fontSize: 10, marginTop: 2, fontWeight: active ? 700 : 500 }}>{t.label}</div>
                  {t.private && <div style={{ fontSize: 10, marginTop: 1, color: "#999", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}>PRIVATE</div>}
                </button>
              );
            })}
          </div>
        </div>
        )}
      </div>
    </header>
  );
}

// ---------- Reusable bits ----------
// A member sets a username here; without one nobody can post under their name, and /profile/$username cannot exist.
// Lowercase letters, numbers and underscores, 3 to 20 characters. Unique in the database (profiles_username_key).
function UsernameSetter({ userId }: { userId: string }) {
  const [value, setValue] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "taken" | "invalid" | "error">("idle");
  const [saved, setSaved] = useState<string | null>(null);
  if (saved) return <div style={{ fontSize: 12, marginTop: 6 }}>Saved as <strong>@{saved}</strong></div>;
  async function save() {
    const name = value.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) { setState("invalid"); return; }
    setState("saving");
    const { error, count } = await supabase.from("profiles").update({ username: name }, { count: "exact" }).eq("user_id", userId);
    let err = error;
    if (!err && count === 0) err = (await supabase.from("profiles").insert({ user_id: userId, username: name })).error;
    if (err) { setState((err as any).code === "23505" ? "taken" : "error"); return; }
    setSaved(name);
  }
  return (
    <div style={{ marginTop: 8 }}>
      <label htmlFor="username-input" style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#999999", marginBottom: 4 }}>
        Choose a username to post under your name
      </label>
      <div style={{ display: "flex", gap: 6 }}>
        <input id="username-input" value={value} onChange={(e) => { setValue(e.target.value); setState("idle"); }} placeholder="username"
          maxLength={20} autoCapitalize="none" autoComplete="off"
          style={{ flex: 1, minWidth: 0, fontSize: 13, padding: "6px 10px", border: "1px solid #E8DDD4", borderRadius: 8, background: "#fff" }} />
        <button type="button" onClick={() => void save()} disabled={state === "saving" || value.trim() === ""}
          style={{ fontSize: 12, fontWeight: 700, padding: "6px 12px", borderRadius: 8, border: "none", background: "#1C0A00", color: "#fff", opacity: state === "saving" ? 0.6 : 1 }}>
          {state === "saving" ? "Saving" : "Save"}
        </button>
      </div>
      {state === "invalid" && <div style={{ fontSize: 11, color: "#A8001C", marginTop: 4 }}>3 to 20 characters: lowercase letters, numbers and underscores.</div>}
      {state === "taken" && <div style={{ fontSize: 11, color: "#A8001C", marginTop: 4 }}>That username is taken.</div>}
      {state === "error" && <div style={{ fontSize: 11, color: "#A8001C", marginTop: 4 }}>Couldn't save. Try again.</div>}
    </div>
  );
}

// 2026-12-20: asked once here, never in the post form. Only people who turn it on see "This is my work on a client"
// when they post their own makeup; Skintea then files that post as A1 (the artist's work on a client).
// Quiet on purpose (Chi, 2026-12-20): a small "Settings" link on your own profile; never shown to anyone else.
function ProfileSettings({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((on) => !on)}
        style={{ background: "none", border: "none", padding: "4px 0", minHeight: 32, color: C.textLight, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
        Settings
      </button>
      {open && (
        <div style={{ maxWidth: 220, textAlign: "left" }}>
          <MakeupProToggle userId={userId} />
          <div style={{ fontSize: 11, color: C.textLight, lineHeight: 1.4 }}>Only you see this. Turn it on if you do makeup for clients.</div>
        </div>
      )}
    </div>
  );
}

function MakeupProToggle({ userId }: { userId: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    void (supabase as any).from("profiles").select("is_makeup_pro").eq("user_id", userId).maybeSingle()
      .then((res: any) => { if (alive) setOn(res.error ? null : !!res.data?.is_makeup_pro); });
    return () => { alive = false; };
  }, [userId]);
  if (on === null) return null;
  async function toggle() {
    const next = !on;
    setOn(next);
    setError(false);
    const res = await (supabase as any).from("profiles").update({ is_makeup_pro: next }).eq("user_id", userId);
    if (res.error) { setOn(!next); setError(true); }
  }
  return (
    <div style={{ marginTop: 8 }}>
      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 13, color: C.textMid, cursor: "pointer" }}>
        <input type="checkbox" checked={on} onChange={() => void toggle()} style={{ width: 18, height: 18, accentColor: "#A8001C" }} />
        I do makeup professionally
      </label>
      {error && <div style={{ fontSize: 11, color: "#A8001C" }}>Couldn't save. Try again.</div>}
    </div>
  );
}

function PrivateLabel() {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: C.textLight, fontWeight: 700, letterSpacing: 0.5, marginBottom: 16 }}>
      <Lock size={12} /> PRIVATE — Only you can see this
    </div>
  );
}

function MatchPill({ match }: { match: Match }) {
  const s = matchStyle(match);
  return <span style={{ display: "inline-block", padding: "3px 8px", borderRadius: 6, background: s.bg, color: s.color, fontSize: 10, fontWeight: 700 }}>{s.label}</span>;
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "28px 0 12px" }}>
      <h2 style={{ fontSize: 14, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: C.ink, margin: 0 }}>{children}</h2>
      {action}
    </div>
  );
}

function FilterRow({ items, active, onChange }: { items: string[]; active: string; onChange: (s: string) => void }) {
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, margin: "0 -16px", padding: "0 16px 4px" }}>
      {items.map(i => {
        const on = i === active;
        return (
          <button key={i} onClick={() => onChange(i)}
            style={{ flexShrink: 0, padding: "7px 14px", borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: "pointer",
              border: `1px solid ${on ? C.ink : C.border}`, background: on ? C.ink : C.surface, color: on ? "#fff" : C.textMid }}>
            {i}
          </button>
        );
      })}
    </div>
  );
}

// `disabled` renders the chips visibly inert (they are kept, not removed) for the wishlists, where no filter is wired up.
function GroupedFilterRow({ groups, active, onChange, includeAll = true, disabled = false }: {
  groups: Array<{ label: string; items: string[] }>;
  active: string;
  onChange: (s: string) => void;
  includeAll?: boolean;
  disabled?: boolean;
}) {
  const chip = (on: boolean): CSSProperties => ({
    flexShrink: 0, borderRadius: 999, fontWeight: 600, whiteSpace: "nowrap",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.55 : 1,
    border: `1px solid ${on && !disabled ? C.ink : C.border}`,
    background: on && !disabled ? C.ink : C.surface,
    color: on && !disabled ? "#fff" : C.textMid,
  });
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", alignItems: "center", margin: "0 -16px", padding: "0 16px 4px" }}>
      {includeAll && (
        <button type="button" disabled={disabled} onClick={() => onChange("All")}
          style={{ ...chip(active === "All"), padding: "7px 14px", fontSize: 12 }}>
          All
        </button>
      )}
      {groups.map((g, gi) => (
        <div key={gi} style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
          <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "#999", padding: "0 4px 0 6px", borderLeft: `1px solid ${C.border}` }}>{g.label}</span>
          {g.items.map(i => (
            <button key={i} type="button" disabled={disabled} onClick={() => onChange(i)}
              style={{ ...chip(i === active), padding: "7px 12px", fontSize: 11 }}>
              {i}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------- Skeleton helpers ----------
function Skel({ h = 14, w = "100%", r = 6, style }: { h?: number; w?: number | string; r?: number; style?: CSSProperties }) {
  return <div style={{ height: h, width: w, background: "#EFEAE3", borderRadius: r, ...style }} />;
}

// ---------- Tab 1: The Tea ----------
type PickCard = { id?: string; name: string; brand: string | null; image_url?: string | null; is_top_pick: boolean };

// The gold badge is printed from each row's own is_top_pick, never from being in this list.
// `emptyHint` is the honest empty state; with no hint the whole section hides while it is empty, so the heading
// never sits over nothing. An error never falls back to other products — it says the picks could not be loaded.
function TopPicksRow({ picks, loading, error, emptyHint }: { picks: PickCard[]; loading?: boolean; error?: boolean; emptyHint?: string }) {
  if (!loading && !error && picks.length === 0 && !emptyHint) return null;
  return (
    <>
      <SectionTitle>★ Top 3 Picks</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        {loading && picks.length === 0 && !error && [0, 1, 2].map(i => (
          <div key={i} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
            <Skel h={110} r={0} />
            <div style={{ padding: 10 }}><Skel h={10} w="80%" /><div style={{ height: 6 }} /><Skel h={9} w="60%" /></div>
          </div>
        ))}
        {error && (
          <div style={{ gridColumn: "1 / -1", fontSize: 12, color: C.bad, background: C.badBg, borderRadius: 10, padding: "12px 14px", fontWeight: 600 }}>
            Couldn't load top picks. Reload the page to try again.
          </div>
        )}
        {!loading && !error && picks.length === 0 && emptyHint && (
          <div style={{ gridColumn: "1 / -1", fontSize: 12, color: C.textLight, padding: "12px 0" }}>{emptyHint}</div>
        )}
        {!error && picks.map((p, i) => (
          <div key={p.id ?? i} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", position: "relative" }}>
            {p.is_top_pick && <div style={{ position: "absolute", top: 8, left: 8, background: C.gold, color: "#fff", fontSize: 10, fontWeight: 800, padding: "3px 6px", borderRadius: 4, letterSpacing: 0.5, zIndex: 1 }}>★ TOP PICK</div>}
            {p.image_url ? (
              <div style={{ aspectRatio: "1", background: `#F5F0EB url(${p.image_url}) center/cover no-repeat` }} />
            ) : (
              <div style={{ aspectRatio: "1", background: "#F5F0EB" }} />
            )}
            <div style={{ padding: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.3 }}>{p.name}</div>
              {p.brand && <div style={{ fontSize: 11, color: C.textLight, marginTop: 2 }}>{p.brand}</div>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function TeaTab({ userId, posts, topPicks, loadingPosts, loadingTopPicks, topPicksError, postsError }: { userId: string | null; posts: Post[]; topPicks: TopPick[]; loadingPosts: boolean; loadingTopPicks: boolean; topPicksError: boolean; postsError: boolean }) {
  // Product posts show as the Tea grid, like the public profile (2026-12-16). Treatment and Surgery Talk posts stay
  // as rows below: they are anonymous to everyone else and only the owner sees them here.
  const [gridPosts, setGridPosts] = useState<GridPost[]>([]);
  const [gridState, setGridState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    let alive = true;
    if (!userId) { setGridPosts([]); setGridState("ready"); return; }
    setGridState("loading");
    void (async () => {
      const { data, error } = await (supabase as any).from("product_posts")
        .select("id, kind, title, body, photo_urls, link_cover_path, link_status, link_platform, page:post_pages!product_posts_page_id_fkey(kind), hidden_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(200);
      if (!alive) return;
      if (error) { setGridState("failed"); return; }
      setGridPosts(((data ?? []) as any[]).map((row) => ({
        id: row.id, kind: row.kind ?? null, title: row.title ?? null, body: row.body ?? null, photoUrls: row.photo_urls ?? [],
        linkCoverPath: row.link_cover_path ?? null, linkStatus: row.link_status ?? null, linkPlatform: row.link_platform ?? null,
        pageKind: (Array.isArray(row.page) ? row.page[0] : row.page)?.kind ?? null,
        hidden: !!row.hidden_at,
      })));
      setGridState("ready");
    })();
    return () => { alive = false; };
  }, [userId]);
  const talkPosts = posts.filter((p) => p.kind !== "product");
  return (
    <>
      <TopPicksRow picks={topPicks} loading={loadingTopPicks} error={topPicksError} />

      <SectionTitle>Posts {gridPosts.length > 0 && <span style={{ fontWeight: 500, color: C.textLight, textTransform: "none", letterSpacing: 0 }}>({gridPosts.length})</span>}</SectionTitle>
      {gridState === "loading" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4 }}>
          {[0,1,2].map(i => <Skel key={i} h={140} r={6} />)}
        </div>
      ) : gridState === "failed" ? (
        <div style={{ fontSize: 12, color: C.bad, background: C.badBg, borderRadius: 10, padding: "12px 14px", fontWeight: 600 }}>
          Couldn't load your posts. Reload the page to try again.
        </div>
      ) : gridPosts.length === 0 ? (
        <div style={{ fontSize: 12, color: C.textLight, textAlign: "center", padding: "20px 10px", border: `0.5px dashed ${C.border}`, borderRadius: 10 }}>
          No posts yet. Tap Spill the tea on the Tea page to post.
        </div>
      ) : (
        <PostGrid label="Your posts" posts={gridPosts} />
      )}

      {(loadingPosts || postsError || talkPosts.length > 0) && (
        <SectionTitle>Treatment & Surgery Talk <span style={{ fontWeight: 500, color: C.textLight, textTransform: "none", letterSpacing: 0 }}>(only you see these)</span></SectionTitle>
      )}
      {loadingPosts ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[0,1,2].map(i => <Skel key={i} h={64} r={10} />)}
        </div>
      ) : postsError ? (
        <div style={{ fontSize: 12, color: C.bad, background: C.badBg, borderRadius: 10, padding: "12px 14px", fontWeight: 600 }}>
          Couldn't load your posts. Reload the page to try again.
        </div>
      ) : talkPosts.length > 0 ? (
        <UserPostList posts={talkPosts} />
      ) : null}
    </>
  );
}

// One row per post: its kind, what it is about, the start of what was written, the date, and a link to where it lives.
function UserPostList({ posts }: { posts: UserPost[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {posts.map((p) => {
        const s = USER_POST_LABEL[p.kind];
        return (
          <Link key={p.key} to={p.href as any}
            style={{ display: "block", padding: "10px 12px", border: `0.5px solid ${C.border}`, borderRadius: 10, background: "#FFFFFF", textDecoration: "none", color: C.ink }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ background: s.bg, color: "#FFFCF8", fontSize: 10, fontWeight: 800, padding: "3px 6px", borderRadius: 3, letterSpacing: "0.08em", flexShrink: 0 }}>{s.label}</span>
              <span style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</span>
              {/* Saved posts: the author added updates since this reader last opened the post (block 7). */}
              {!!p.newUpdates && (
                <span style={{ background: "#A8001C", color: "#FFFCF8", fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 999, flexShrink: 0 }}>
                  {p.newUpdates} new {p.newUpdates === 1 ? "update" : "updates"}
                </span>
              )}
              <span style={{ marginLeft: "auto", fontSize: 11, color: C.textLight, flexShrink: 0 }}>{new Date(p.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
            </div>
            {p.snippet && (
              <div style={{ fontSize: 12, color: C.textMid, marginTop: 4, lineHeight: 1.4, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{p.snippet}</div>
            )}
          </Link>
        );
      })}
    </div>
  );
}

// ---------- Tab 2: My Shelf ----------
function ShelfTab({ shelfItems, setShelfItems, loadingShelf, shelfError, userId, onShelfAdded }: { shelfItems: ShelfItem[]; setShelfItems: React.Dispatch<React.SetStateAction<ShelfItem[]>>; loadingShelf: boolean; shelfError: boolean; userId: string | null; onShelfAdded: (it: ShelfItem) => void }) {
  const navigate = useNavigate();
  // Two sections (2026-12-13): "Using" and "Tried, not for me" (status 'tossed'). Each keeps the category rows.
  const sections = useMemo(() => {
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
      { key: "using" as const, title: "Using", groups: groupByCategory(shelfItems.filter(i => shelfSectionOf(i.status) === "using")) },
      { key: "tried" as const, title: "Tried, not for me", groups: groupByCategory(shelfItems.filter(i => shelfSectionOf(i.status) === "tried")) },
    ];
  }, [shelfItems]);

  // The user's own starred shelf items only. Global picks are not the user's shelf, so they are never substituted here.
  const shelfTopPicks: PickCard[] = useMemo(() => (
    shelfItems.filter(i => i.is_top_pick).slice(0, 3).map(i => ({
      id: i.id, name: i.product_name, brand: i.brand, image_url: i.image_url, is_top_pick: true,
    }))
  ), [shelfItems]);

  const [active, setActive] = useState("All");
  const shelfFilterGroups = [
    { label: "Skincare", items: SKINCARE_CATS },
    { label: "Makeup", items: MAKEUP_CATS },
    { label: "Other", items: ["Perfume", "Body Care", "Device"] },
  ];
  const [addOpen, setAddOpen] = useState<{ category?: string } | null>(null);

  // "Recommended in N answers" (2026-12-13 design): their answers on questions that name a shelf product with
  // Repurchased or Would buy again. Same rule as the public profile.
  const [recommended, setRecommended] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    let alive = true;
    if (!userId) { setRecommended(new Map()); return; }
    void (async () => {
      const { data, error } = await (supabase as any).from("product_post_comments")
        .select("id, product_id, verdict, created_at, product_posts!inner(kind)")
        .eq("user_id", userId).is("parent_id", null).not("product_id", "is", null).eq("product_posts.kind", "D1").limit(500);
      if (!alive || error) return;
      setRecommended(recommendedCounts(((data ?? []) as any[]).map((row) => ({
        id: row.id, productId: row.product_id ?? null, verdict: row.verdict ?? null, category: null, createdAt: row.created_at,
      }))));
    })();
    return () => { alive = false; };
  }, [userId]);

  const toggleTopPick = async (itemId: string, current: boolean) => {
    setShelfItems(prev => prev.map(i => i.id === itemId ? { ...i, is_top_pick: !current } : i));
    await supabase.from("shelf_items" as any).update({ is_top_pick: !current }).eq("id", itemId);
  };

  // Owner actions on one shelf row: move between the two sections, hide from the public profile, mark a PR item as
  // bought again. The row changes on screen first and goes back if the save fails.
  const [manageId, setManageId] = useState<string | null>(null);
  const [shelfActionError, setShelfActionError] = useState<string | null>(null);
  const manageItem = manageId ? shelfItems.find(i => i.id === manageId) ?? null : null;
  const patchItem = async (itemId: string, patch: { status?: string | null; is_public?: boolean; rebought_at?: string }) => {
    const before = shelfItems.find(i => i.id === itemId);
    if (!before) return;
    setShelfActionError(null);
    setShelfItems(prev => prev.map(i => i.id === itemId ? { ...i, ...patch } : i));
    const { error } = await supabase.from("shelf_items").update(patch).eq("id", itemId);
    if (error) {
      setShelfItems(prev => prev.map(i => i.id === itemId ? before : i));
      setShelfActionError("Couldn't update that item. Try again.");
    }
  };
  const smallBtn: CSSProperties = { width: "100%", minHeight: 44, borderRadius: 8, border: `1px solid ${C.borderStrong}`, background: C.surface, color: C.ink, fontSize: 11, fontWeight: 700, cursor: "pointer", padding: "4px 6px", lineHeight: 1.2 };
  const markStyle: CSSProperties = { display: "inline-block", fontSize: 10, fontWeight: 800, letterSpacing: 0.3, padding: "2px 5px", borderRadius: 3, border: `1px solid ${C.borderStrong}`, color: C.textMid, background: C.bg, marginTop: 4, marginRight: 4 };

  return (
    <>
      <TopPicksRow
        picks={shelfTopPicks}
        loading={loadingShelf && shelfItems.length === 0}
        emptyHint={shelfItems.length > 0 ? "No top picks yet. Tap ★ on a shelf product to feature it here." : undefined}
      />
      <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
        <button onClick={() => setAddOpen({})}
          style={{ padding: "7px 12px", borderRadius: 999, border: `1px solid ${C.ink}`, background: C.ink, color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          + Add to Shelf
        </button>
      </div>
      <div style={{ marginTop: 8 }}>
        <GroupedFilterRow groups={shelfFilterGroups} active={active} onChange={setActive} />
      </div>
      {loadingShelf && shelfItems.length === 0 && (
        <div style={{ marginTop: 24, display: "flex", gap: 10 }}>
          {[0,1,2].map(i => <Skel key={i} h={170} w={120} r={10} />)}
        </div>
      )}
      {!loadingShelf && shelfError && (
        <div style={{ marginTop: 24, fontSize: 12, color: C.bad, background: C.badBg, borderRadius: 10, padding: "12px 14px", fontWeight: 600 }}>
          Couldn't load your shelf. Reload the page to try again.
        </div>
      )}
      {!loadingShelf && !shelfError && shelfItems.length === 0 && (
        <div style={{ marginTop: 24, fontSize: 12, color: C.textLight, textAlign: "center", padding: "20px 10px", border: `0.5px dashed ${C.border}`, borderRadius: 10 }}>
          Your shelf is empty. Save products to start.
        </div>
      )}
      {!loadingShelf && !shelfError && shelfActionError && (
        <div role="alert" style={{ marginTop: 16, fontSize: 12, color: C.bad, background: C.badBg, borderRadius: 10, padding: "10px 12px", fontWeight: 600 }}>
          {shelfActionError}
        </div>
      )}
      {shelfItems.length > 0 && sections.map((section) => {
        const groups = active === "All" ? section.groups : section.groups.filter(([c]) => c === active);
        return (
          <section key={section.key} aria-label={section.title} style={{ marginTop: 28 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, paddingBottom: 6, borderBottom: `1px solid ${C.borderStrong}` }}>{section.title}</div>
            {groups.length === 0 && (
              <div style={{ marginTop: 12, fontSize: 12, color: C.textLight }}>
                {section.key === "tried" ? "Nothing here yet." : "Nothing here."}
              </div>
            )}
            {groups.map(([cat, items]) => (
              <div key={cat} style={{ marginTop: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{cat}</div>
                <div style={{ display: "flex", gap: 10, overflowX: "auto", margin: "0 -16px", padding: "0 16px 8px" }}>
                  {items.map((p) => {
                    const cardStyle: CSSProperties = { flexShrink: 0, width: 132, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", position: "relative", display: "flex", flexDirection: "column" };
                    const body = (
                      <>
                        {p.image_url ? (
                          <div style={{ aspectRatio: "1", background: `#F5F0EB url(${p.image_url}) center/cover no-repeat` }} />
                        ) : (
                          <div style={{ aspectRatio: "1", background: "#F5F0EB", display: "grid", placeItems: "center", fontSize: 36 }}>{p.emoji ?? ""}</div>
                        )}
                        <div style={{ padding: "8px 8px 0" }}>
                          <div style={{ fontSize: 11, fontWeight: 700, lineHeight: 1.2, minHeight: 26 }}>{p.product_name}</div>
                          {p.brand && <div style={{ fontSize: 10, color: C.textLight, margin: "2px 0 0" }}>{p.brand}</div>}
                          {p.shade && <div style={{ fontSize: 10, color: C.textMid, margin: "2px 0 0" }}>Shade: {p.shade}</div>}
                          {p.product_id && recommendedLabel(recommended.get(p.product_id)) && (
                            <div style={{ fontSize: 10, color: C.bad, margin: "4px 0 0", fontWeight: 700 }}>{recommendedLabel(recommended.get(p.product_id))}</div>
                          )}
                          {isMatch(p.match) && <div style={{ marginTop: 6 }}><MatchPill match={p.match} /></div>}
                        </div>
                      </>
                    );
                    return (
                      <div key={p.id} style={cardStyle}>
                        {p.is_top_pick && <div style={{ position: "absolute", top: 6, left: 6, background: C.gold, color: "#fff", fontSize: 10, fontWeight: 800, padding: "2px 5px", borderRadius: 3, letterSpacing: 0.5, zIndex: 2 }}>TOP PICK</div>}
                        <button
                          onClick={() => toggleTopPick(p.id, p.is_top_pick)}
                          aria-label={p.is_top_pick ? "Remove from top picks" : "Add to top picks"}
                          style={{ position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: "50%", background: "#fff", border: "none", boxShadow: "0 1px 3px rgba(0,0,0,0.12)", display: "grid", placeItems: "center", cursor: "pointer", zIndex: 2 }}
                        >
                          <Star size={12} fill={p.is_top_pick ? "#C9A227" : "transparent"} color={p.is_top_pick ? "#C9A227" : "#999"} />
                        </button>
                        {p.product_id ? (
                          <Link to="/product-detail/$id" params={{ id: p.product_id }} style={{ display: "block", textDecoration: "none", color: "inherit" }}>
                            {body}
                          </Link>
                        ) : body}
                        <div style={{ padding: "0 8px 8px", marginTop: "auto" }}>
                          <div>
                            {p.is_pr && <span style={markStyle}>{p.rebought_at ? "PR → Bought it again" : "PR"}</span>}
                            {!p.is_public && <span style={markStyle}>Hidden</span>}
                          </div>
                          {p.is_pr && !p.rebought_at && (
                            <button type="button" onClick={() => void patchItem(p.id, { rebought_at: new Date().toISOString() })} style={{ ...smallBtn, marginTop: 6 }}>
                              I bought it again
                            </button>
                          )}
                          <button type="button" onClick={() => { setShelfActionError(null); setManageId(p.id); }} style={{ ...smallBtn, marginTop: 6 }}>
                            Move or hide
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {section.key === "using" && (
                    <button onClick={() => setAddOpen({ category: cat })} aria-label={`Add to ${cat}`}
                      style={{ flexShrink: 0, width: 120, minHeight: 150, border: `1.5px dashed ${C.borderStrong}`, borderRadius: 10, background: "transparent", cursor: "pointer", display: "grid", placeItems: "center", color: C.textLight }}>
                      <Plus size={22} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>
        );
      })}
      {manageItem && (
        <Sheet onClose={() => setManageId(null)}>
          <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, paddingRight: 36 }}>{manageItem.product_name}</div>
          {manageItem.shade && <div style={{ fontSize: 13, color: C.textMid, marginTop: 2 }}>Shade: {manageItem.shade}</div>}
          <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
            <button
              type="button"
              onClick={() => { void patchItem(manageItem.id, { status: shelfSectionOf(manageItem.status) === "using" ? "tossed" : null }); setManageId(null); }}
              style={{ ...smallBtn, fontSize: 13, minHeight: 48 }}
            >
              {shelfSectionOf(manageItem.status) === "using" ? "Move to Tried, not for me" : "Move to Using"}
            </button>
            <button
              type="button"
              onClick={() => { void patchItem(manageItem.id, { is_public: !manageItem.is_public }); setManageId(null); }}
              style={{ ...smallBtn, fontSize: 13, minHeight: 48 }}
            >
              {manageItem.is_public ? "Hide from my public profile" : "Show on my public profile"}
            </button>
          </div>
          <div style={{ fontSize: 12, color: C.textLight, marginTop: 12 }}>
            {manageItem.is_public ? "Anyone who opens your profile can see this item." : "Only you can see this item."}
          </div>
        </Sheet>
      )}
      {addOpen && userId && (
        <AddShelfSheet
          userId={userId}
          defaultCategory={addOpen.category}
          onClose={() => setAddOpen(null)}
          onSaved={(it) => { onShelfAdded(it); setAddOpen(null); }}
        />
      )}
      {addOpen && !userId && (
        <Sheet onClose={() => setAddOpen(null)}>
          <div style={{ fontSize: 16, fontWeight: 800, color: C.ink }}>Sign in to add to your shelf</div>
        </Sheet>
      )}
    </>
  );
}

export const SKINCARE_CATS = ["Cleanser", "Toner", "Serum", "Moisturizer", "Sunscreen", "Face Mask", "Eye Cream", "Other"];
export const MAKEUP_CATS = ["Foundation & Concealer", "Blush, Bronzer & Highlighter", "Eyeshadow & Liner", "Mascara & Lashes", "Lip Color", "Lip Gloss & Liner", "Brow", "Primer & Setting", "Other Makeup"];
export const TOP_LEVEL_CATS = ["Skincare", "Makeup", "Perfume", "Body Care", "Device"];
export const ALL_SHELF_CATS = [...SKINCARE_CATS, ...MAKEUP_CATS, "Perfume", "Body Care", "Device"];

function topLevelFor(cat: string | undefined | null): string {
  if (!cat) return "Skincare";
  if (SKINCARE_CATS.includes(cat)) return "Skincare";
  if (MAKEUP_CATS.includes(cat)) return "Makeup";
  if (TOP_LEVEL_CATS.includes(cat)) return cat;
  return "Skincare";
}
function defaultSubFor(top: string): string {
  if (top === "Skincare") return "Cleanser";
  if (top === "Makeup") return "Lip Color";
  return top;
}

function TypePickerRow({ items, active, onChange }: { items: string[]; active: string; onChange: (s: string) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {items.map(i => {
        const on = i === active;
        return (
          <button key={i} type="button" onClick={() => onChange(i)}
            style={{ padding: "8px 12px", borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: "pointer",
              border: `1px solid ${on ? "#1C0A00" : C.border}`,
              background: on ? "#1C0A00" : C.surface,
              color: on ? "#fff" : C.textMid }}>
            {i}
          </button>
        );
      })}
    </div>
  );
}

type ProductSearchRow = { id: string; name: string; brand: string; category: string | null; subcategory: string | null; image_url: string | null; price: number | null };

function useProductSearch(query: string) {
  const [results, setResults] = useState<ProductSearchRow[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!q) { setResults([]); setLoading(false); return; }
    setLoading(true);
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from("products")
          .select("id,name,brand,category,subcategory,image_url,price")
          .eq("is_active", true)
          .or(`name.ilike.%${q}%,brand.ilike.%${q}%`)
          .limit(10);
        if (alive) setResults(((data as any[]) ?? []) as ProductSearchRow[]);
      } catch { if (alive) setResults([]); }
      finally { if (alive) setLoading(false); }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [query]);
  return { results, loading };
}

function ProductSearchList({ query, onPick }: { query: string; onPick: (p: ProductSearchRow) => void }) {
  const { results, loading } = useProductSearch(query);
  if (!query.trim()) return null;
  if (loading) return <div style={{ fontSize: 12, color: C.textLight, padding: "8px 4px" }}>Searching…</div>;
  if (results.length === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden", background: C.surface }}>
      {results.map((p, i) => (
        <button key={p.id} type="button" onClick={() => onPick(p)}
          style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, background: "transparent", border: "none", borderTop: i === 0 ? "none" : `1px solid ${C.border}`, cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
          <div style={{ width: 40, height: 40, borderRadius: 6, background: p.image_url ? `#F5F0EB url(${p.image_url}) center/cover no-repeat` : "#F5F0EB", flexShrink: 0, display: "grid", placeItems: "center", fontSize: 18 }}>
            {!p.image_url && "🧴"}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.ink, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
            <div style={{ fontSize: 10, color: C.textLight, marginTop: 2 }}>
              {p.brand}{p.subcategory ? ` · ${p.subcategory}` : ""}
            </div>
          </div>
          {p.price != null && <div style={{ fontSize: 11, fontWeight: 700, color: C.ink }}>${Number(p.price).toFixed(2)}</div>}
        </button>
      ))}
    </div>
  );
}

function AddShelfSheet({ userId, defaultCategory, onClose, onSaved }: { userId: string; defaultCategory?: string; onClose: () => void; onSaved: (it: ShelfItem) => void }) {
  const [query, setQuery] = useState("");
  const [manual, setManual] = useState(false);
  const [picked, setPicked] = useState<ProductSearchRow | null>(null);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const initialTop = topLevelFor(defaultCategory);
  const initialCategory = defaultCategory && ALL_SHELF_CATS.includes(defaultCategory)
    ? defaultCategory
    : defaultSubFor(initialTop);
  const [topLevel, setTopLevel] = useState<string>(initialTop);
  const [category, setCategory] = useState<string>(initialCategory);
  const [emoji, setEmoji] = useState("🧴");
  // No verdict is preselected: "Fits you" is the user's call, not ours.
  const [match, setMatch] = useState<Match | null>(null);
  const [isTopPick, setIsTopPick] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onPick = (p: ProductSearchRow) => {
    setPicked(p);
    setName(p.name);
    setBrand(p.brand);
    setImageUrl(p.image_url);
    setProductId(p.id);
    const subcat = (p as any).subcategory ?? p.category;
    if (subcat) {
      const tl = topLevelFor(subcat);
      setTopLevel(tl);
      if (ALL_SHELF_CATS.includes(subcat)) setCategory(subcat);
      else if (p.category) { const tl2 = topLevelFor(p.category); setTopLevel(tl2); setCategory(defaultSubFor(tl2)); }
      else setCategory(defaultSubFor(tl));
    }
    setQuery("");
    setManual(true);
  };

  const reset = () => {
    setPicked(null); setName(""); setBrand(""); setImageUrl(null); setProductId(null); setManual(false);
  };

  const save = async () => {
    setErr(null);
    if (!name.trim()) { setErr("Product name is required"); return; }
    setSaving(true);
    try {
      if (productId) {
        const { data: existing } = await (supabase as any)
          .from("shelf_items")
          .select("id")
          .eq("user_id", userId)
          .eq("product_id", productId)
          .limit(1);
        if (existing?.length) {
          setErr("Already on your shelf");
          setSaving(false);
          return;
        }
      }
      const payload = {
        user_id: userId,
        product_id: productId,
        product_name: name.trim(),
        brand: brand.trim() || null,
        category,
        emoji: emoji.trim() || "🧴",
        match,
        image_url: imageUrl,
        is_top_pick: isTopPick,
        is_public: true,
      };
      const { data, error } = await supabase.from("shelf_items" as any).insert(payload).select().single();
      if (error) throw error;
      const row = data as any;
      // No row came back, so there is nothing to show. Never invent a card with a client-side id.
      if (!row?.id) {
        setErr("Saved, but the item couldn't be loaded back. Reload the page to see your shelf.");
        setSaving(false);
        return;
      }
      onSaved({
        id: row.id,
        product_id: row.product_id ?? null,
        category: row.category,
        product_name: row.product_name,
        brand: row.brand,
        emoji: row.emoji,
        match: row.match,
        is_top_pick: row.is_top_pick,
        image_url: row.image_url ?? null,
        status: row.status ?? null,
        is_public: row.is_public !== false,
        is_pr: row.is_pr === true,
        rebought_at: row.rebought_at ?? null,
        shade: row.shade ?? null,
      } as ShelfItem);
    } catch (e: any) {
      setErr(e?.message ?? "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const pillStyle = (m: Match) => {
    const s = matchStyle(m);
    const on = match === m;
    return {
      padding: "8px 12px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer",
      border: `1px solid ${on ? s.color : C.border}`,
      background: on ? s.bg : C.surface,
      color: on ? s.color : C.textMid,
      flex: 1,
    } as CSSProperties;
  };

  const inputStyle: CSSProperties = { width: "100%", padding: "10px 12px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 14, background: C.surface, color: C.ink, boxSizing: "border-box" };
  const labelStyle: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: C.textMid, marginBottom: 6, display: "block" };

  return (
    <Sheet onClose={onClose}>
      <div style={{ fontSize: 18, fontWeight: 800, color: C.ink, marginBottom: 16 }}>Add to Shelf</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {!manual && (
          <>
            <div>
              <label style={labelStyle}>Search products</label>
              <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search products..." style={inputStyle} />
            </div>
            <ProductSearchList query={query} onPick={onPick} />
            <button type="button" onClick={() => setManual(true)}
              style={{ background: "transparent", border: "none", color: C.textMid, fontSize: 12, fontWeight: 600, textDecoration: "underline", cursor: "pointer", alignSelf: "flex-start", padding: 0 }}>
              Not finding it? Add manually
            </button>
          </>
        )}
        {manual && (
          <>
            {picked && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, border: `1px solid ${C.border}`, borderRadius: 8, background: C.surface }}>
                <div style={{ width: 44, height: 44, borderRadius: 6, background: imageUrl ? `#F5F0EB url(${imageUrl}) center/cover no-repeat` : "#F5F0EB", flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>{name}</div>
                  <div style={{ fontSize: 10, color: C.textLight }}>{brand}</div>
                </div>
                <button type="button" onClick={reset} style={{ background: "transparent", border: "none", color: C.textLight, cursor: "pointer", fontSize: 11, textDecoration: "underline" }}>Change</button>
              </div>
            )}
            {!picked && (
              <>
                <div>
                  <label style={labelStyle}>Product name</label>
                  <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. CeraVe Foaming Cleanser" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Brand</label>
                  <input value={brand} onChange={e => setBrand(e.target.value)} placeholder="e.g. CeraVe" style={inputStyle} />
                </div>
                <button type="button" onClick={() => setManual(false)}
                  style={{ background: "transparent", border: "none", color: C.textMid, fontSize: 12, fontWeight: 600, textDecoration: "underline", cursor: "pointer", alignSelf: "flex-start", padding: 0 }}>
                  ← Back to search
                </button>
              </>
            )}
          </>
        )}
        <div>
          <label style={labelStyle}>Type</label>
          <TypePickerRow
            items={TOP_LEVEL_CATS}
            active={topLevel}
            onChange={(tl) => {
              setTopLevel(tl);
              setCategory(defaultSubFor(tl));
            }}
          />
        </div>
        {(topLevel === "Skincare" || topLevel === "Makeup") && (
          <div>
            <label style={labelStyle}>Category</label>
            <TypePickerRow
              items={topLevel === "Skincare" ? SKINCARE_CATS : MAKEUP_CATS}
              active={category}
              onChange={setCategory}
            />
          </div>
        )}
        <div>
          <label style={labelStyle}>Match — optional, your call</label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => setMatch(m => m === "good" ? null : "good")} style={pillStyle("good")}>✓ Fits you</button>
            <button type="button" onClick={() => setMatch(m => m === "warn" ? null : "warn")} style={pillStyle("warn")}>△ Check</button>
            <button type="button" onClick={() => setMatch(m => m === "bad" ? null : "bad")} style={pillStyle("bad")}>✕ Avoid</button>
          </div>
          {match === null && <div style={{ fontSize: 11, color: C.textLight, marginTop: 6 }}>Leave this unset if you haven't decided — no verdict shows on the card.</div>}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0" }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: C.ink }}>Mark as Top Pick ★</span>
          <button type="button" onClick={() => setIsTopPick(v => !v)}
            style={{ width: 28, height: 16, borderRadius: 8, background: isTopPick ? "#A8001C" : "#ddd", position: "relative", border: "none", cursor: "pointer", padding: 0 }}>
            <span style={{ position: "absolute", top: 2, left: isTopPick ? 14 : 2, width: 12, height: 12, borderRadius: "50%", background: "#fff", transition: "left 0.15s" }} />
          </button>
        </div>
        {err && <div style={{ fontSize: 12, color: "#A8001C" }}>{err}</div>}
        <button onClick={save} disabled={saving}
          style={{ marginTop: 4, padding: "12px 16px", borderRadius: 10, border: "none", background: C.ink, color: "#fff", fontSize: 14, fontWeight: 700, cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? "Saving…" : "Save to shelf"}
        </button>
      </div>
    </Sheet>
  );
}

// ---------- Tab 3: Saved ----------
function CrimsonLabel({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#A8001C", margin: "20px 0 10px" }}>{children}</div>;
}

function SavedTab({ userId }: { userId: string | null }) {
  const [active, setActive] = useState("Recently Saved");
  const navigate = useNavigate();
  const [savedProducts, setSavedProducts] = useState<SavedProductRow[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const categoryImages = useCategoryImages();
  const [savedClinics, setSavedClinics] = useState<Array<{ id: string; name: string; neighborhood: string | null; best_for: string[] | null; photos: unknown; category: string | null; }>>([]);
  const [savedPosts, setSavedPosts] = useState<UserPost[]>([]);
  const [savedPostsError, setSavedPostsError] = useState(false);
  // Sub-tab inside Saved Posts. null = not chosen yet: the default is Looks when the person has at least one
  // saved look, otherwise Posts. The list arrives after mount, so the default is derived, not set in useState.
  const [savedView, setSavedView] = useState<"looks" | "posts" | null>(null);
  // Stage 9: look pages saved with Save look (saved_looks, only the member sees them), newest first.
  const [savedLookPages, setSavedLookPages] = useState<{ id: string; title: string; picture: string | null }[]>([]);

  useEffect(() => {
    if (!userId) { setLoadingProducts(false); return; }
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("saved_products" as any)
          .select("id, product_id, products(id,name,brand,category,subcategory,image_url)")
          .eq("user_id", userId)
          .order("created_at", { ascending: false });
        if (alive) setSavedProducts(((data as any[]) ?? []) as SavedProductRow[]);
      } catch { if (alive) setSavedProducts([]); }
      finally { if (alive) setLoadingProducts(false); }
    })();
    (async () => {
      const { data: scs } = await supabase
        .from("saved_clinics")
        .select("clinic_id, clinics!inner(id,name,neighborhood,best_for,photos,category,listing_filter)")
        .eq("user_id", userId)
        .eq("clinics.listing_filter", "passed");
      if (alive) setSavedClinics(((scs as any[]) ?? []).map(r => r.clinics).filter(Boolean));
      const lookRes = await (supabase as any).from("saved_looks")
        .select("page_id, created_at, post_pages!saved_looks_page_id_fkey(id, name, occasion, person:people!post_pages_person_id_fkey(name))")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(200);
      if (!lookRes.error && alive) {
        const pages = ((lookRes.data ?? []) as any[]).map((row) => Array.isArray(row.post_pages) ? row.post_pages[0] : row.post_pages).filter(Boolean);
        let pictures = new Map<string, string | null>();
        let withPosts = new Set<string>();
        if (pages.length) {
          const postRes = await readAllPages<any>((from, to) => (supabase as any).from("product_posts").select("id, page_id, kind, created_at, photo_urls, link_cover_path, link_status")
            .in("page_id", pages.map((page: any) => page.id)).is("hidden_at", null).order("id").range(from, to)).then((r) => ({ data: r.rows, error: r.error }));
          const rows = ((postRes.error ? [] : postRes.data) ?? []) as any[];
          // If the posts can't be read, keep every saved look (no pictures) rather than showing none.
          withPosts = postRes.error ? new Set(pages.map((page: any) => page.id as string)) : new Set(rows.map((row) => row.page_id as string));
          pictures = new Map(pages.map((page: any) => [page.id, connectionThumbnail(rows.filter((row) => row.page_id === page.id).map((row) => ({
            id: row.id, kind: row.kind, fires: null, createdAt: row.created_at,
            picture: gridThumbnail(row.photo_urls, coverUrl(import.meta.env.VITE_SUPABASE_URL, row.link_cover_path, row.link_status)),
          })), null)]));
        }
        if (alive) setSavedLookPages(pages.filter((page: any) => withPosts.has(page.id)).map((page: any) => {
          const person = Array.isArray(page.person) ? page.person[0] : page.person;
          return { id: page.id, title: lookPageTitle(person?.name, page.occasion, page.name), picture: pictures.get(page.id) ?? null };
        }));
      }
      const saved = await fetchSavedPosts(userId);
      if (alive) { setSavedPosts(saved.posts); setSavedPostsError(saved.error); }
    })();
    return () => { alive = false; };
  }, [userId]);

  const flatSaved = savedProducts
    .map(r => r.products ? { rowId: r.id, ...r.products } : null)
    .filter(Boolean) as Array<{ rowId: string; id: string; name: string; brand: string | null; category: string | null; subcategory: string | null; image_url: string | null }>;
  // Products carry the chip value in `subcategory` ("Cleanser", "Serum"…); `category` is the top level, so filtering
  // on it matched nothing and every chip read "No saved products yet."
  const items = active === "Recently Saved"
    ? flatSaved
    : flatSaved.filter(s => (s.subcategory ?? s.category) === active);

  // Saved Looks (Look Tea posts, photo-first) and everything else (Treatment Talk, Surgery Talk and product-text
  // saves), which keeps the rows this section has always shown.
  const savedLooks = savedPosts.filter((p) => p.isLook === true);
  const savedOtherPosts = savedPosts.filter((p) => p.isLook !== true);
  const savedViewNow = savedView ?? (savedLooks.length + savedLookPages.length > 0 ? "looks" : "posts");

  const removeSaved = async (rowId: string) => {
    setSavedProducts(rows => rows.filter(r => r.id !== rowId));
    try { await supabase.from("saved_products" as any).delete().eq("id", rowId); } catch {}
  };

  const addToShelf = async (p: { id: string; name: string; brand: string | null; category: string | null; image_url?: string | null }) => {
    if (!userId) return;
    try {
      const { data: existing } = await (supabase as any)
        .from("shelf_items")
        .select("id")
        .eq("user_id", userId)
        .eq("product_id", p.id)
        .limit(1);
      if (existing?.length) return;
      await supabase.from("shelf_items" as any).insert({
        user_id: userId,
        product_id: p.id,
        category: p.category ?? "Other",
        product_name: p.name,
        brand: p.brand,
        emoji: null,
        match: null,
        image_url: p.image_url ?? null,
        is_top_pick: false,
        is_public: true,
      });
    } catch {}
  };

  const unsaveClinic = async (id: string) => {
    setSavedClinics(cs => cs.filter(c => c.id !== id));
    if (userId) await supabase.from("saved_clinics").delete().eq("user_id", userId).eq("clinic_id", id);
  };


  return (
    <>
      <PrivateLabel />

      {/* Section 1 — Products saved */}
      <FilterRow items={SAVED_FILTERS} active={active} onChange={setActive} />
      {loadingProducts ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10, marginTop: 16 }}>
          {[0,1,2,3].map(i => <Skel key={i} h={170} r={12} />)}
        </div>
      ) : items.length === 0 ? (
        <div style={{ marginTop: 16, fontSize: 12, color: C.textLight, textAlign: "center", padding: "20px 10px", border: `0.5px dashed ${C.border}`, borderRadius: 10 }}>
          No saved products yet.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10, marginTop: 16 }}>
          {items.map((p) => (
            <div key={p.rowId} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
              <Link to="/product-detail/$id" params={{ id: p.id }} style={{ display: "block", textDecoration: "none", color: "inherit" }}>
                {p.image_url ? (
                  <div style={{ aspectRatio: "1.3", background: `#F5F0EB url(${p.image_url}) center/cover no-repeat` }} />
                ) : (
                  <div style={{ aspectRatio: "1.3", background: "#F5F0EB", display: "grid", placeItems: "center", fontSize: 44 }}>{"🧴"}</div>
                )}
                <div style={{ padding: "10px 10px 0" }}>
                  <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.3 }}>{p.name}</div>
                  {(p.subcategory || p.category) && <div style={{ fontSize: 10, color: C.textLight, marginTop: 2 }}>{p.subcategory ?? p.category}</div>}
                </div>
              </Link>
              <div style={{ padding: "0 10px 10px", display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                <button onClick={() => addToShelf(p)} style={{ width: "100%", background: "#1C0A00", color: "#FFFCF8", border: "none", borderRadius: 6, padding: 7, fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Add to My Shelf</button>
                <button disabled title="Adding to your Gift Me list from here isn't available yet" style={{ width: "100%", background: "#FFFCF8", color: "#999", border: "0.5px solid #E8DDD4", borderRadius: 6, padding: 7, fontSize: 10, fontWeight: 700, cursor: "not-allowed" }}>🎁 Add to Gift Me · not yet</button>
                <button onClick={() => removeSaved(p.rowId)} style={{ width: "100%", background: "transparent", color: "#777", border: "0.5px solid #E8DDD4", borderRadius: 6, padding: 6, fontSize: 10, fontWeight: 600, cursor: "pointer" }}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Section 2 — Saved Clinics */}
      <CrimsonLabel>Saved Clinics</CrimsonLabel>
      {savedClinics.length === 0 ? (
        <div style={{ fontSize: 12, color: C.textLight, textAlign: "center", padding: "16px 8px", border: `0.5px solid #E8DDD4`, borderRadius: 10, background: "#FFFFFF" }}>
          No saved clinics yet. Tap ♥ on any clinic to save it.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {savedClinics.map(cl => {
            const tags = (cl.best_for ?? []).slice(0, 3);
            return (
              <div key={cl.id}
                onClick={() => navigate({ to: "/clinics/$id", params: { id: cl.id } })}
                style={{ background: "#FFFFFF", border: `0.5px solid #E8DDD4`, borderRadius: 12, overflow: "hidden", cursor: "pointer" }}>
                {/* One image path for every clinic surface. No clinic has photos, so this is the category image
                    marked "Photo coming soon" — never tan tiles posing as extra photos. */}
                <ClinicImage images={displayImages(cl, categoryImages)} height={96} />
                <div style={{ padding: 10, position: "relative" }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#1C0A00" }}>{cl.name}</div>
                  {cl.neighborhood && <div style={{ fontSize: 10, color: "#999", marginTop: 2 }}>{cl.neighborhood}</div>}
                  {tags.length > 0 && (
                    <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
                      {tags.map((t, i) => (
                        <span key={i} style={{ background: "#F0E8E0", color: "#1C0A00", fontSize: 9, fontWeight: 600, padding: "2px 6px", borderRadius: 3 }}>{t}</span>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); unsaveClinic(cl.id); }}
                    style={{ position: "absolute", bottom: 8, right: 10, background: "transparent", border: "none", padding: 4, cursor: "pointer" }}>
                    <Heart size={16} color="#A8001C" fill="#A8001C" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Section 3 — Saved Posts: saved Product Talk posts (saved_posts, post_type 'product', 2026-12-06), Treatment
          Talk saves (saved_posts, post_type 'treatment') and Surgery Talk saves (surgery_saves), each with its post's
          content. The section always renders; with nothing saved it says so. Looks (photo-first) and Posts (the rows
          this section has always shown) are two views of the same list. */}
      <CrimsonLabel>Saved Posts</CrimsonLabel>
      {savedPostsError ? (
        <div style={{ fontSize: 12, color: C.bad, background: C.badBg, borderRadius: 10, padding: "12px 14px", fontWeight: 600 }}>
          Couldn't load your saved posts. Reload the page to try again.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
            {([{ id: "looks", label: "Looks" }, { id: "posts", label: "Posts" }] as const).map((t) => {
              const on = savedViewNow === t.id;
              return (
                <button key={t.id} type="button" onClick={() => setSavedView(t.id)}
                  style={{ background: on ? "#1C0A00" : "#FFFFFF", color: on ? "#FFFCF8" : C.textMid, border: on ? "none" : "0.5px solid #E8DDD4", borderRadius: 99, padding: "10px 16px", minHeight: 44, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                  {t.label}
                </button>
              );
            })}
          </div>

          {savedViewNow === "looks" ? (
            savedLooks.length + savedLookPages.length === 0 ? (
              <div style={{ fontSize: 13, color: C.textLight, textAlign: "center", padding: "20px 10px", border: `0.5px dashed ${C.border}`, borderRadius: 10 }}>
                No saved looks yet. Tap Save look on any Look Tea.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                {savedLookPages.map((page) => (
                  <Link key={`page:${page.id}`} to="/looks/$pageId" params={{ pageId: page.id }} aria-label={page.title} style={{ display: "block", textDecoration: "none", color: C.ink }}>
                    <div style={{ aspectRatio: "4 / 5", borderRadius: 8, overflow: "hidden", background: "#F5F0EB" }}>
                      {page.picture ? <img src={page.picture} alt={page.title} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <LookTextTile title={page.title} />}
                    </div>
                  </Link>
                ))}
                {savedLooks.map((p) => (
                  <Link key={p.key} to={p.href as any} style={{ display: "block", textDecoration: "none", color: C.ink }}>
                    {p.photoUrl ? (
                      <div style={{ aspectRatio: "4 / 5", borderRadius: 8, overflow: "hidden", background: "#F5F0EB" }}>
                        <img src={p.photoUrl} alt={p.title} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                      </div>
                    ) : (
                      <div style={{ aspectRatio: "4 / 5", borderRadius: 8, overflow: "hidden" }}><LookTextTile title={p.title} /></div>
                    )}
                  </Link>
                ))}
              </div>
            )
          ) : savedOtherPosts.length === 0 ? (
            <div style={{ fontSize: 13, color: C.textLight, textAlign: "center", padding: "20px 10px", border: `0.5px dashed ${C.border}`, borderRadius: 10 }}>
              No saved posts yet. Tap the bookmark on a Treatment Talk or Surgery Talk post to save it.
            </div>
          ) : (
            <UserPostList posts={savedOtherPosts} />
          )}
        </>
      )}
    </>
  );
}

// ---------- Tab: Gift Me ----------
function GiftMeTab({ quizResult, userId }: { quizResult: any; userId: string | null }) {
  const [giftSubTab, setGiftSubTab] = useState<"needs" | "skincare" | "makeup">("needs");
  const [activeRoutineTab, setActiveRoutineTab] = useState("cleanser");
  const [skincareWishlist, setSkincareWishlist] = useState<GiftItem[]>([]);
  const [makeupWishlist, setMakeupWishlist] = useState<GiftItem[]>([]);
  const [addWish, setAddWish] = useState<{ type: "skincare" | "makeup" } | null>(null);

  useEffect(() => {
    if (!userId) { setSkincareWishlist([]); setMakeupWishlist([]); return; }
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("gift_wishlist" as any)
          .select("id,product_id,product_name,brand,category,emoji,affiliate_url,affiliate_store,type,image_url")
          .eq("user_id", userId)
          .order("created_at", { ascending: false });
        if (!alive) return;
        const all = ((data as any[]) ?? []) as GiftItem[];
        setSkincareWishlist(all.filter(i => i.type === "skincare"));
        setMakeupWishlist(all.filter(i => i.type === "makeup"));
      } catch {
        if (alive) { setSkincareWishlist([]); setMakeupWishlist([]); }
      }
    })();
    return () => { alive = false; };
  }, [userId]);

  const removeItem = async (item: GiftItem) => {
    if (item.type === "skincare") setSkincareWishlist(l => l.filter(x => x.id !== item.id));
    else setMakeupWishlist(l => l.filter(x => x.id !== item.id));
    try { await supabase.from("gift_wishlist" as any).delete().eq("id", item.id); } catch {}
  };

  const ROUTINE_TABS = [
    { num: 1, key: "cleanser", label: "Cleanser" },
    { num: 2, key: "toner", label: "Toner" },
    { num: 3, key: "serum", label: "Serum" },
    { num: 4, key: "moisturizer", label: "Moisturizer" },
    { num: 5, key: "spf", label: "SPF" },
    { num: 6, key: "mask", label: "Mask" },
  ];

  // Only the name the user's own quiz produced. No quiz, no attribution — the banner does not render at all.
  const characterName: string | null = typeof quizResult?.persona?.name === "string" ? quizResult.persona.name : null;

  const subTabs: Array<{ id: "needs" | "skincare" | "makeup"; label: string }> = [
    { id: "needs", label: "My Needs" },
    { id: "skincare", label: "Skincare Wishlist" },
    { id: "makeup", label: "Makeup Wishlist" },
  ];

  const pillStyle = (on: boolean) => ({
    background: on ? "#1C0A00" : "#fff",
    color: on ? "#FFFCF8" : "#999",
    border: on ? "none" : "0.5px solid #E8DDD4",
    borderRadius: 99,
    padding: "6px 14px",
    fontSize: 10,
    fontWeight: 700,
    whiteSpace: "nowrap" as const,
    cursor: "pointer",
  });

  const renderWishlist = (
    list: GiftItem[],
    filterGroups: Array<{ label: string; items: string[] }>,
    badge: { bg: string; color: string; border: string; text: string },
    addText: string,
    wishType: "skincare" | "makeup",
  ) => {
    const activeFilter = "All";
    return (
      <>
        {/* Wishlist filtering isn't wired up, so the chips are shown disabled rather than silently doing nothing. */}
        <div style={{ marginBottom: 4 }}>
          <GroupedFilterRow groups={filterGroups} active={activeFilter} onChange={() => {}} disabled />
        </div>
        <div style={{ fontSize: 10, color: "#999", marginBottom: 12 }}>Filtering isn't available yet.</div>
        {list.length === 0 ? (
          <div style={{ fontSize: 12, color: "#999", textAlign: "center", padding: "20px 10px", border: "0.5px dashed #E8DDD4", borderRadius: 10 }}>
            Nothing on your wishlist yet.
          </div>
        ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {list.map((item) => (
            <div key={item.id} style={{ background: "#fff", border: "0.5px solid #E8DDD4", borderRadius: 10, overflow: "hidden" }}>
              {item.product_id ? (
                <Link to="/product-detail/$id" params={{ id: item.product_id }} style={{ display: "block", textDecoration: "none" }}>
                  <div style={{ height: 75, background: item.image_url ? `#FFFCF8 url(${item.image_url}) center/cover no-repeat` : "#FFFCF8", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, borderBottom: "0.5px solid #E8DDD4", position: "relative" }}>
                    {!item.image_url && (item.emoji ?? "🎁")}
                    <span style={{ position: "absolute", top: 5, right: 5, fontSize: 10, fontWeight: 800, padding: "2px 6px", borderRadius: 99, background: badge.bg, color: badge.color, border: `0.5px solid ${badge.border}` }}>{badge.text}</span>
                  </div>
                </Link>
              ) : (
                <div style={{ height: 75, background: item.image_url ? `#FFFCF8 url(${item.image_url}) center/cover no-repeat` : "#FFFCF8", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, borderBottom: "0.5px solid #E8DDD4", position: "relative" }}>
                  {!item.image_url && (item.emoji ?? "🎁")}
                  <span style={{ position: "absolute", top: 5, right: 5, fontSize: 10, fontWeight: 800, padding: "2px 6px", borderRadius: 99, background: badge.bg, color: badge.color, border: `0.5px solid ${badge.border}` }}>{badge.text}</span>
                </div>
              )}
              <div style={{ padding: "7px 8px 8px" }}>
                {item.category && <div style={{ fontSize: 10, color: "#A8001C", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{item.category}</div>}
                {item.brand && <div style={{ fontSize: 10, color: "#999" }}>{item.brand}</div>}
                <div style={{ fontSize: 11, fontWeight: 700, color: "#1C0A00", marginBottom: 5 }}>{item.product_name}</div>
                <div style={{ display: "flex", gap: 4 }}>
                  {/* With no affiliate_url there is nothing to link to, so no button renders — a styled box that
                      looks like a link but cannot be clicked is worse than nothing. */}
                  {item.affiliate_url && (
                    <a href={item.affiliate_url} target="_blank" rel="noopener noreferrer" style={{ flex: 1, background: "#1C0A00", color: "#FFFCF8", borderRadius: 6, padding: 6, fontSize: 10, fontWeight: 700, textAlign: "center", textDecoration: "none" }}>Buy{item.affiliate_store ? ` → ${item.affiliate_store}` : ""}</a>
                  )}
                  <button type="button" onClick={() => removeItem(item)} aria-label={`Remove ${item.product_name} from wishlist`} style={{ marginLeft: "auto", width: 26, height: 26, background: "#FFFCF8", border: "0.5px solid #E8DDD4", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#777", cursor: "pointer", flexShrink: 0 }}>×</button>
                </div>
              </div>
            </div>
          ))}
        </div>
        )}
        <button onClick={() => setAddWish({ type: wishType })} style={{ width: "100%", border: "1.5px dashed #E8DDD4", borderRadius: 10, background: "transparent", padding: 12, fontSize: 11, fontWeight: 600, color: "#999", marginTop: 8, cursor: "pointer" }}>{addText}</button>
      </>
    );
  };

  return (
    <div style={{ paddingBottom: 80 }}>
      <div style={{ background: "#1C0A00", borderRadius: 12, padding: "12px 14px", margin: "14px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: "#FFFCF8", marginBottom: 3 }}>🎁 Share your list</div>
          <div style={{ fontSize: 10, color: "rgba(255,252,248,0.55)", lineHeight: 1.4 }}>Friends and family can see your needs and buy the perfect gift.</div>
        </div>
        {/* Kept, disabled: there is no share link to hand out yet. */}
        <button type="button" disabled title="Sharing your list isn't available yet" style={{ background: "transparent", color: "rgba(255,252,248,0.5)", border: "1px solid rgba(255,252,248,0.3)", borderRadius: 99, padding: "8px 14px", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap", cursor: "not-allowed" }}>Share link · not yet</button>
      </div>

      <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 14, paddingBottom: 2 }}>
        {subTabs.map(t => (
          <button key={t.id} onClick={() => setGiftSubTab(t.id)} style={pillStyle(giftSubTab === t.id)}>{t.label}</button>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button onClick={() => setAddWish({ type: giftSubTab === "makeup" ? "makeup" : "skincare" })}
          style={{ padding: "7px 12px", borderRadius: 999, border: "1px solid #1C0A00", background: "#1C0A00", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          + Add to Wishlist
        </button>
      </div>

      {giftSubTab === "needs" && (
        <>
          {characterName && (
            <div style={{ background: "#F0FAF1", border: "0.5px solid #2D7A3A", borderRadius: 8, padding: "8px 12px", display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
              <div style={{ width: 7, height: 7, background: "#2D7A3A", borderRadius: "50%", flexShrink: 0 }} />
              <div style={{ fontSize: 10, color: "#2D7A3A", fontWeight: 600, lineHeight: 1.35 }}>
                Routine built for <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic", fontWeight: 700 }}>{characterName}</span> skin — from your quiz.
              </div>
            </div>
          )}

          {/* Routine steps: the chips select a step but no step content is built yet, so they are visibly disabled
              rather than looking interactive and doing nothing. */}
          <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 4 }}>
            {ROUTINE_TABS.map(t => {
              const on = activeRoutineTab === t.key;
              return (
                <button key={t.key} type="button" disabled title="Routine steps aren't available yet" style={{ background: "#fff", color: "#999", borderRadius: 99, border: "0.5px solid #E8DDD4", padding: "6px 12px", fontSize: 10, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", cursor: "not-allowed", opacity: on ? 1 : 0.6 }}>
                  <span style={{ fontSize: 10, fontWeight: 800 }}>{t.num}</span> {t.label}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 10, color: "#999", marginBottom: 12 }}>Routine steps aren't available yet.</div>

          <div style={{ marginTop: 24, marginBottom: 10, fontSize: 11, fontWeight: 800, color: "#1C0A00", textTransform: "uppercase", letterSpacing: "0.06em" }}>Skincare Wishlist</div>
          {renderWishlist(
            skincareWishlist,
            [{ label: "Skincare", items: SKINCARE_CATS }],
            { bg: "#F0FAF1", color: "#2D7A3A", border: "#2D7A3A", text: "Skin" },
            "+ Add skincare to wishlist",
            "skincare",
          )}

          <div style={{ marginTop: 24, marginBottom: 10, fontSize: 11, fontWeight: 800, color: "#1C0A00", textTransform: "uppercase", letterSpacing: "0.06em" }}>Makeup Wishlist</div>
          {renderWishlist(
            makeupWishlist,
            [{ label: "Makeup", items: MAKEUP_CATS }],
            { bg: "#FFF0F5", color: "#C2185B", border: "#C2185B", text: "Makeup" },
            "+ Add makeup to wishlist",
            "makeup",
          )}
        </>
      )}

      {giftSubTab === "skincare" && renderWishlist(
        skincareWishlist,
        [{ label: "Skincare", items: SKINCARE_CATS }],
        { bg: "#F0FAF1", color: "#2D7A3A", border: "#2D7A3A", text: "Skin" },
        "+ Add skincare to wishlist",
        "skincare",
      )}

      {giftSubTab === "makeup" && renderWishlist(
        makeupWishlist,
        [{ label: "Makeup", items: MAKEUP_CATS }],
        { bg: "#FFF0F5", color: "#C2185B", border: "#C2185B", text: "Makeup" },
        "+ Add makeup to wishlist",
        "makeup",
      )}
      {addWish && userId && (
        <AddWishlistSheet
          userId={userId}
          type={addWish.type}
          onClose={() => setAddWish(null)}
          onSaved={(it: GiftItem) => {
            if (it.type === "skincare") setSkincareWishlist(prev => [it, ...prev]);
            else setMakeupWishlist(prev => [it, ...prev]);
            setAddWish(null);
          }}
        />
      )}
      {addWish && !userId && (
        <Sheet onClose={() => setAddWish(null)}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#1C0A00" }}>Sign in to add to your wishlist</div>
        </Sheet>
      )}
    </div>
  );
}

// ---------- Tab 4: Skin Chart ----------
function AddWishlistSheet({ userId, type, onClose, onSaved }: { userId: string; type: "skincare" | "makeup"; onClose: () => void; onSaved: (it: GiftItem) => void }) {
  const [query, setQuery] = useState("");
  const [manual, setManual] = useState(false);
  const [picked, setPicked] = useState<ProductSearchRow | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [emoji, setEmoji] = useState("🎁");
  const [url, setUrl] = useState("");
  const [store, setStore] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onPick = (p: ProductSearchRow) => {
    setPicked(p);
    setName(p.name);
    setBrand(p.brand);
    setCategory(p.subcategory ?? p.category ?? "");
    setImageUrl(p.image_url);
    setProductId(p.id);
    setQuery("");
    setManual(true);
  };

  const reset = () => {
    setPicked(null); setName(""); setBrand(""); setCategory(""); setImageUrl(null); setProductId(null); setManual(false);
  };

  const save = async () => {
    setErr(null);
    if (!name.trim()) { setErr("Product name is required"); return; }
    setSaving(true);
    try {
      if (productId) {
        const { data: existing } = await (supabase as any)
          .from("gift_wishlist")
          .select("id")
          .eq("user_id", userId)
          .eq("product_id", productId)
          .maybeSingle();
        if (existing) {
          setErr("Already on your wishlist");
          setSaving(false);
          return;
        }
      }
      const payload = {
        user_id: userId,
        product_id: productId,
        product_name: name.trim(),
        brand: brand.trim() || null,
        category: category.trim() || null,
        emoji: emoji.trim() || "🎁",
        image_url: imageUrl,
        affiliate_url: url.trim() || null,
        affiliate_store: store.trim() || null,
        type,
        is_public: true,
      };
      const { data, error } = await supabase.from("gift_wishlist" as any).insert(payload).select().single();
      if (error) throw error;
      const row = data as any;
      // Same rule as the shelf sheet: no row back, no card. Never mint a client-side id for a row we did not read.
      if (!row?.id) {
        setErr("Saved, but the item couldn't be loaded back. Reload the page to see your wishlist.");
        setSaving(false);
        return;
      }
      onSaved({
        id: row.id,
        product_id: row.product_id ?? null,
        product_name: row.product_name,
        brand: row.brand,
        category: row.category,
        emoji: row.emoji,
        affiliate_url: row.affiliate_url,
        affiliate_store: row.affiliate_store,
        type: row.type,
        image_url: row.image_url ?? null,
      });
    } catch (e: any) {
      setErr(e?.message ?? "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #E8DDD4", borderRadius: 8, fontSize: 14, background: "#fff", color: "#1C0A00", boxSizing: "border-box" };
  const labelStyle: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: "#666", marginBottom: 6, display: "block" };
  const badge = type === "skincare"
    ? { bg: "#F0FAF1", color: "#2D7A3A", border: "#2D7A3A", text: "Skin" }
    : { bg: "#FFF0F5", color: "#C2185B", border: "#C2185B", text: "Makeup" };

  return (
    <Sheet onClose={onClose}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: "#1C0A00" }}>Add to Wishlist</div>
        <span style={{ fontSize: 9, fontWeight: 800, padding: "3px 8px", borderRadius: 99, background: badge.bg, color: badge.color, border: `0.5px solid ${badge.border}`, textTransform: "uppercase", letterSpacing: 0.4 }}>{badge.text}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {!manual && (
          <>
            <div><label style={labelStyle}>Search products</label><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search products..." style={inputStyle} /></div>
            <ProductSearchList query={query} onPick={onPick} />
            <button type="button" onClick={() => setManual(true)}
              style={{ background: "transparent", border: "none", color: "#5C4033", fontSize: 12, fontWeight: 600, textDecoration: "underline", cursor: "pointer", alignSelf: "flex-start", padding: 0 }}>
              Not finding it? Add manually
            </button>
          </>
        )}
        {manual && picked && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, border: "1px solid #E8DDD4", borderRadius: 8, background: "#fff" }}>
            <div style={{ width: 44, height: 44, borderRadius: 6, background: imageUrl ? `#F5F0EB url(${imageUrl}) center/cover no-repeat` : "#F5F0EB", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#1C0A00" }}>{name}</div>
              <div style={{ fontSize: 10, color: "#999" }}>{brand}</div>
            </div>
            <button type="button" onClick={reset} style={{ background: "transparent", border: "none", color: "#999", cursor: "pointer", fontSize: 11, textDecoration: "underline" }}>Change</button>
          </div>
        )}
        {manual && !picked && (
          <>
            <div><label style={labelStyle}>Product name</label><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Rhode Peptide Lip Tint" style={inputStyle} /></div>
            <div><label style={labelStyle}>Brand</label><input value={brand} onChange={e => setBrand(e.target.value)} style={inputStyle} /></div>
            <div><label style={labelStyle}>Category</label><input value={category} onChange={e => setCategory(e.target.value)} placeholder="e.g. Lip, Serum, SPF" style={inputStyle} /></div>
            <button type="button" onClick={() => setManual(false)}
              style={{ background: "transparent", border: "none", color: "#5C4033", fontSize: 12, fontWeight: 600, textDecoration: "underline", cursor: "pointer", alignSelf: "flex-start", padding: 0 }}>
              ← Back to search
            </button>
          </>
        )}
        <div><label style={labelStyle}>Emoji</label><input value={emoji} onChange={e => setEmoji(e.target.value)} maxLength={4} style={{ ...inputStyle, width: 80, textAlign: "center", fontSize: 22 }} /></div>
        <div><label style={labelStyle}>Affiliate link</label><input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://..." style={inputStyle} /></div>
        <div><label style={labelStyle}>Store name</label><input value={store} onChange={e => setStore(e.target.value)} placeholder="e.g. Sephora, Amazon" style={inputStyle} /></div>
        {err && <div style={{ fontSize: 12, color: "#A8001C" }}>{err}</div>}
        <button onClick={save} disabled={saving}
          style={{ marginTop: 4, padding: "12px 16px", borderRadius: 10, border: "none", background: "#1C0A00", color: "#FFFCF8", fontSize: 14, fontWeight: 700, cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? "Saving…" : "Save to wishlist"}
        </button>
      </div>
    </Sheet>
  );
}

function ChartTab({ logs, onAdd, onEdit }: { logs: TLog[]; onAdd: () => void; onEdit: (l: TLog) => void }) {
  const navigate = useNavigate();
  const [treatFilter, setTreatFilter] = useState("All");
  const treats = treatFilter === "All" ? logs : logs.filter(t => (t.category ?? "") === treatFilter);

  return (
    <>
      <PrivateLabel />

      {/* Skin Chart: nothing records a skin measurement yet — no table, no query, so there is nothing to chart and
          no heading is shown. Re-add the section here (heading + chart) with the query the moment measurements exist. */}

      {/* Treatment log */}
      <SectionTitle action={
        <button onClick={onAdd} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.surface, fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
          <Plus size={12} /> Add
        </button>
      }>Treatment Log</SectionTitle>
      {/* Nothing to filter until there is at least one log. */}
      {logs.length > 0 && <FilterRow items={TREAT_FILTERS} active={treatFilter} onChange={setTreatFilter} />}
      <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
        {treats.length === 0 && (
          <div style={{ fontSize: 12, color: C.textLight, textAlign: "center", padding: "20px 10px", border: `0.5px dashed ${C.border}`, borderRadius: 10 }}>
            No treatments logged yet. Tap Add to log your first.
          </div>
        )}
        {treats.map(t => (
          <div key={t.id} onClick={() => onEdit(t)} role="button"
            style={{ textAlign: "left", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, cursor: "pointer", width: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ fontSize: 32 }}>{t.emoji ?? "💉"}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <TreatmentNameLink name={t.treatment_name} slug={t.treatment_slug} />
                <div style={{ fontSize: 11, color: C.textLight }}>{t.category ?? "—"} · {t.date ?? ""}</div>
                {t.clinic_id && t.clinic_name && (
                  <div
                    onClick={(e) => { e.stopPropagation(); navigate({ to: "/clinics/$id", params: { id: t.clinic_id! } }); }}
                    style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 600, color: "#A8001C", textDecoration: "underline", marginTop: 4, cursor: "pointer" }}>
                    {t.clinic_name} <ArrowRight size={10} />
                  </div>
                )}
              </div>
              {/* An unrated log shows no stars at all — five empty stars would read as a rating of zero. */}
              {t.rating != null && (
                <div style={{ display: "flex", gap: 1 }}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} size={12} fill={i < t.rating! ? C.gold : "transparent"} color={i < t.rating! ? C.gold : C.borderStrong} />
                  ))}
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {(t.fixed ?? []).map(f => <span key={f} style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: C.goodBg, color: C.good }}>✓ Fixed {f}</span>)}
              {(t.working ?? []).map(w => <span key={w} style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: C.warnBg, color: C.warn }}>△ {w}</span>)}
            </div>
            <div style={{ fontSize: 11, color: C.textLight, marginTop: 8 }}>Tap to edit →</div>
          </div>
        ))}
      </div>


      {/* Share */}
      <div style={{ background: C.ink, color: "#fff", borderRadius: 14, padding: 20, marginTop: 28 }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>📋 Share with your Dermatologist</div>
        <div style={{ fontSize: 13, opacity: 0.75, marginTop: 6, lineHeight: 1.5 }}>No more explaining from scratch. Send this before your appointment.</div>
        {/* Both controls are kept and shown disabled: neither the link nor the PDF export is built yet. */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
          <button type="button" disabled title="Sharing this chart isn't available yet" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 0", borderRadius: 8, background: "transparent", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.3)", fontSize: 12, fontWeight: 700, cursor: "not-allowed" }}>
            <Link2 size={14} /> Get Link
          </button>
          <button type="button" disabled title="PDF export isn't available yet" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 0", borderRadius: 8, background: "transparent", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.3)", fontSize: 12, fontWeight: 700, cursor: "not-allowed" }}>
            <Download size={14} /> PDF
          </button>
        </div>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", marginTop: 8 }}>Not available yet — neither the link nor the PDF is built.</div>
      </div>

    </>
  );
}


// ---------- Bottom sheet ----------
function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto", background: C.bg, borderRadius: "16px 16px 0 0", padding: "20px 18px 32px", position: "relative" }}>
        <div style={{ width: 40, height: 4, background: C.borderStrong, borderRadius: 999, margin: "0 auto 14px" }} />
        <button onClick={onClose}
          style={{ position: "absolute", top: 14, right: 14, width: 30, height: 30, borderRadius: "50%", background: C.surface, border: `1px solid ${C.border}`, display: "grid", placeItems: "center", cursor: "pointer" }}>
          <X size={14} />
        </button>
        {children}
      </div>
    </div>
  );
}

// ---------- What I've Done strip ----------
function WhatIveDoneStrip({ logs, onTogglePublic, onAdd }: { logs: TLog[]; onTogglePublic: (id: string, next: boolean) => void; onAdd: () => void }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#A8001C" }}>What I've Done</div>
      </div>
      <div style={{ display: "flex", gap: 10, overflowX: "auto", scrollbarWidth: "none", margin: "0 -16px", padding: "0 16px 4px" }}>
        {logs.map(l => (
          <div key={l.id} style={{ flexShrink: 0, width: 130, background: "#FFFFFF", border: "0.5px solid #E8DDD4", borderRadius: 10, padding: 10 }}>
            <TreatmentNameLink name={l.treatment_name} slug={l.treatment_slug} />
            {l.clinic_name && (
              <div style={{ fontSize: 11, color: "#A8001C", marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.clinic_name}</div>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
              <span style={{ fontSize: 10, color: "#999" }}>{l.cost ?? ""}</span>
              <button
                type="button"
                aria-label="Toggle public"
                onClick={() => onTogglePublic(l.id, !l.is_public)}
                style={{ width: 28, height: 16, borderRadius: 8, background: l.is_public ? "#A8001C" : "#ddd", position: "relative", border: "none", cursor: "pointer", padding: 0 }}>
                <span style={{ position: "absolute", top: 2, left: l.is_public ? 14 : 2, width: 12, height: 12, borderRadius: "50%", background: "#fff", transition: "left 0.15s" }} />
              </button>
            </div>
          </div>
        ))}
        <button onClick={onAdd}
          style={{ flexShrink: 0, width: 80, minHeight: 90, border: "0.5px dashed #E8DDD4", borderRadius: 10, background: "transparent", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, color: "#999", fontFamily: "inherit" }}>
          <Plus size={18} />
          <span style={{ fontSize: 10 }}>log treatment</span>
        </button>
      </div>
      {/* Describes exactly what the toggle writes (treatment_logs.is_public). There is no subscriber audience. */}
      <div style={{ fontSize: 10, color: "#999", marginTop: 6 }}>Toggle on = shown on your public profile · off = private to you</div>
    </div>
  );
}

// ---------- Treatment Log add/edit sheet ----------
// Links only to a slug that came from the treatments table (the page backfills `treatment_slug` from the active
// treatments list when it loads the logs). A log whose treatment has no active slug renders as plain text: slugifying
// the typed name client-side produced URLs like /treatments/my-botox-thing that do not exist.
function TreatmentNameLink({ name, slug, style }: { name: string; slug: string | null; style?: CSSProperties }) {
  const navigate = useNavigate();

  const handleClick = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (slug) navigate({ to: "/treatments/$slug", params: { slug } });
  };

  const baseStyle: CSSProperties = {
    fontSize: 13,
    fontWeight: 700,
    color: "#1C0A00",
    lineHeight: 1.2,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    textDecoration: "none",
    cursor: slug ? "pointer" : "default",
    background: "none",
    border: "none",
    padding: 0,
    fontFamily: "inherit",
    display: "block",
    width: "100%",
    textAlign: "left",
    ...style,
  };

  if (!slug) return <div style={baseStyle}>{name}</div>;
  return (
    <button type="button" style={baseStyle} onClick={handleClick}>{name}</button>
  );
}

function TreatmentLogSheet({ userId, initial, onClose, onSaved }: {
  userId: string;
  initial: TLog | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [treatmentName, setTreatmentName] = useState(initial?.treatment_name ?? "");
  const [treatmentId, setTreatmentId] = useState<string | null>(initial?.treatment_id ?? null);
  const [treatmentSlug, setTreatmentSlug] = useState<string | null>(initial?.treatment_slug ?? null);
  const [treatmentSuggestions, setTreatmentSuggestions] = useState<Array<{ id: string; name: string; slug: string | null; category: string | null }>>([]);
  const [category, setCategory] = useState(initial?.category ?? "");
  const [clinicQuery, setClinicQuery] = useState(initial?.clinic_name ?? "");
  const [clinicId, setClinicId] = useState<string | null>(initial?.clinic_id ?? null);
  const [cost, setCost] = useState(initial?.cost ?? "");
  const initialMonth = initial?.date ? String(initial.date).slice(0, 7) : "";
  const [month, setMonth] = useState(initialMonth);
  // No default rating: an untouched form must not publish a 5-star verdict the user never gave.
  const [rating, setRating] = useState<number | null>(initial?.rating ?? null);
  const [fixedText, setFixedText] = useState((initial?.fixed ?? []).join(", "));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [emoji, setEmoji] = useState(initial?.emoji ?? "💉");
  const [suggestions, setSuggestions] = useState<Array<{ id: string; name: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicQuery || clinicQuery === initial?.clinic_name) { setSuggestions([]); return; }
    let alive = true;
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("clinics")
        .select("id,name")
        .eq("listing_filter", "passed")
        .ilike("name", `%${clinicQuery}%`)
        .limit(5);
      if (alive) setSuggestions((data as any[]) ?? []);
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [clinicQuery, initial?.clinic_name]);

  useEffect(() => {
    if (!treatmentName || treatmentId) { setTreatmentSuggestions([]); return; }
    let alive = true;
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("treatments")
        .select("id,name,slug,category")
        .ilike("name", `%${treatmentName}%`)
        .eq("active", true)
        .limit(6);
      if (alive) setTreatmentSuggestions((data as any[]) ?? []);
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [treatmentName, treatmentId]);

  const save = async () => {
    if (!treatmentName.trim()) return;
    if (rating == null) { setErrorMsg("Choose a rating before saving."); return; }
    setSaving(true);
    setErrorMsg(null);
    let finalId = treatmentId;
    let finalSlug = treatmentSlug;
    if (finalId && !finalSlug) {
      const { data: t } = await supabase
        .from("treatments")
        .select("slug")
        .eq("id", finalId)
        .eq("active", true)
        .maybeSingle();
      finalSlug = (t as any)?.slug ?? null;
    }
    if (!finalId) {
      const { data: t } = await supabase
        .from("treatments")
        .select("id,slug")
        .ilike("name", treatmentName.trim())
        .eq("active", true)
        .maybeSingle();
      if (t) {
        finalId = (t as any).id ?? null;
        finalSlug = (t as any).slug ?? finalSlug;
      }
    }
    const payload = {
      user_id: userId,
      treatment_id: finalId,
      treatment_slug: finalSlug,
      treatment_name: treatmentName.trim(),
      category: category || null,
      clinic_id: clinicId,
      clinic_name: clinicQuery || null,
      cost: cost || null,
      date: month ? `${month}-01` : null,
      rating,
      fixed: fixedText.split(",").map(s => s.trim()).filter(Boolean),
      notes: notes || null,
      emoji,
      is_public: initial?.is_public ?? false,
    };
    const { error } = initial
      ? await supabase.from("treatment_logs").update(payload).eq("id", initial.id)
      : await supabase.from("treatment_logs").insert(payload);
    setSaving(false);
    if (error) {
      setErrorMsg(error.message || "Could not save. Please try again.");
      return;
    }
    onSaved();
  };

  const remove = async () => {
    if (!initial) return;
    await supabase.from("treatment_logs").delete().eq("id", initial.id);
    onSaved();
  };

  const input = { width: "100%", border: "0.5px solid #E8DDD4", background: "#fff", borderRadius: 8, padding: "10px 12px", fontSize: 14, color: "#1C0A00", fontFamily: "inherit" } as const;
  const label = { fontSize: 11, fontWeight: 700, color: "#1C0A00", marginBottom: 4, display: "block" } as const;

  return (
    <Sheet onClose={onClose}>
      <div style={{ fontSize: 18, fontWeight: 800, color: "#1C0A00", marginBottom: 14 }}>{initial ? "Edit treatment" : "Log a treatment"}</div>

      <div style={{ display: "grid", gap: 12 }}>
        <div style={{ position: "relative" }}>
          <label style={label}>Treatment name</label>
          <input
            style={input}
            value={treatmentName}
            onChange={e => { setTreatmentName(e.target.value); setTreatmentId(null); setTreatmentSlug(null); }}
            placeholder="Search treatments…"
          />
          {treatmentSuggestions.length > 0 && (
            <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "#fff", border: "0.5px solid #E8DDD4", borderRadius: 8, marginTop: 4, zIndex: 6, maxHeight: 200, overflowY: "auto" }}>
              {treatmentSuggestions.map(s => (
                <button key={s.id} type="button"
                  onClick={() => {
                    setTreatmentId(s.id);
                    setTreatmentSlug(s.slug);
                    setTreatmentName(s.name);
                    if (s.category && !category) setCategory(s.category);
                    setTreatmentSuggestions([]);
                  }}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", fontSize: 13, background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", color: "#1C0A00" }}>
                  {s.name}{s.category ? <span style={{ color: "#999", fontSize: 11 }}> · {s.category}</span> : null}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label style={label}>Category</label>
            <select style={input} value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">Select…</option>
              <option value="Injection">Injection</option>
              <option value="Light Therapy">Light Therapy</option>
              <option value="Facial">Facial</option>
              <option value="Surgery">Surgery</option>
            </select>
          </div>
          <div>
            <label style={label}>Emoji</label>
            <input style={input} value={emoji} onChange={e => setEmoji(e.target.value)} maxLength={2} />
          </div>
        </div>
        <div style={{ position: "relative" }}>
          <label style={label}>Clinic</label>
          <input style={input} value={clinicQuery} onChange={e => { setClinicQuery(e.target.value); setClinicId(null); }} placeholder="Search clinics…" />
          {suggestions.length > 0 && (
            <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "#fff", border: "0.5px solid #E8DDD4", borderRadius: 8, marginTop: 4, zIndex: 5, maxHeight: 180, overflowY: "auto" }}>
              {suggestions.map(s => (
                <button key={s.id} type="button"
                  onClick={() => { setClinicId(s.id); setClinicQuery(s.name); setSuggestions([]); }}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", fontSize: 13, background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", color: "#1C0A00" }}>{s.name}</button>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label style={label}>Cost</label>
            <input style={input} value={cost} onChange={e => setCost(e.target.value)} placeholder="$250" />
          </div>
          <div>
            <label style={label}>Month</label>
            <input style={input} type="month" value={month} onChange={e => setMonth(e.target.value)} />
          </div>
        </div>
        <div>
          <label style={label}>Rating — required</label>
          <div style={{ display: "flex", gap: 4 }}>
            {[1,2,3,4,5].map(n => (
              <button key={n} type="button" aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => setRating(n)} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 2 }}>
                <Star size={20} fill={rating != null && n <= rating ? C.gold : "transparent"} color={rating != null && n <= rating ? C.gold : C.borderStrong} />
              </button>
            ))}
          </div>
          {rating == null && <div style={{ fontSize: 11, color: "#999", marginTop: 4 }}>Pick a rating to save this log.</div>}
        </div>
        <div>
          <label style={label}>What it fixed</label>
          <input style={input} value={fixedText} onChange={e => setFixedText(e.target.value)} placeholder="e.g. texture, dullness" />
        </div>
        <div>
          <label style={label}>Notes</label>
          <textarea style={{ ...input, minHeight: 80, resize: "vertical" }} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
      </div>

      {errorMsg && (
        <div style={{ marginTop: 12, padding: "10px 12px", background: "rgba(168,0,28,0.08)", border: "0.5px solid rgba(168,0,28,0.3)", borderRadius: 8, color: "#A8001C", fontSize: 12, fontWeight: 600 }}>{errorMsg}</div>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
        <button onClick={save} disabled={saving || !treatmentName.trim() || rating == null}
          style={{ flex: 1, background: "#A8001C", color: "#FFFCF8", border: "none", borderRadius: 8, padding: 13, fontSize: 14, fontWeight: 800, cursor: (saving || rating == null) ? "not-allowed" : "pointer", opacity: (saving || !treatmentName.trim() || rating == null) ? 0.6 : 1, fontFamily: "inherit" }}>
          {saving ? "Saving…" : (initial ? "Save changes" : "Log treatment")}
        </button>
        {initial && (
          <button onClick={remove} style={{ background: "transparent", color: "#999", border: "0.5px solid #E8DDD4", borderRadius: 8, padding: "13px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Delete</button>
        )}
      </div>
    </Sheet>
  );
}
