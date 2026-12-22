import { useSessionUser } from "@/lib/session";
import { blocksReadyFor, useBlockedIds } from "@/lib/blocks";
import { useCurrentAvatar } from "@/lib/currentAvatars";
import { skinTypeLabel } from "@/lib/skinTypes";
import LookTextTile from "@/components/LookTextTile";
import { lookThumbnail } from "@/lib/lookThumbnails";
import { createFileRoute, useNavigate, useSearch, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ReactNode, ComponentType } from "react";
import { Play, ExternalLink, ArrowLeft, Gift, Bookmark, Layers, ChevronDown, ChevronUp } from "lucide-react";
import AppFrame from "@/components/AppFrame";
import { supabase } from "@/integrations/supabase/client";
import { hasIngredientData, readSkinType } from "@/lib/ingredientFlags";
import type { SkinType } from "@/lib/ingredientFlags";
import { MIN_TAGGED, isOpinionRow, opinionShares, aggregate } from "@/lib/opinionAggregate";
import { excerptStart, excerptTerms } from "@/lib/quoteExcerpt";
import { buildShopButtons, fetchShopData, logOutboundClick } from "@/lib/retailerShop";
import type { ShopButton } from "@/lib/retailerShop";
import type { LookTeaItem } from "@/components/LookTeaCard";
import { similarProducts, sortReviews, type ReviewRow } from "@/lib/productReviews";
import { readSavedSkinType, SKIN_PICK_KEY } from "@/lib/skinPick";

const DISCLOSURE_LABELS: Record<string, string> = {
  ad: "#ad",
  sponsored: "Sponsored",
  gifted: "Gifted",
  pr_sample: "PR sample",
  brand_program: "Brand program",
  brand_owned: "Brand account",
  states_no_ad: "States no ad",
};

const MAKEUP_CATEGORIES = new Set(["Lip", "Base Makeup", "Cheek & Contour", "Eye Makeup"]);

const SECTION_LABEL_CLS = "text-[9px] font-bold uppercase tracking-[0.14em] text-brand-crimson";

const SKIN_ORDER = ["oily", "sensitive", "combination", "normal", "dry"] as const;

const AGE_ORDER: { key: string; label: string; sub: string }[] = [
  { key: "teens", label: "Teens", sub: "13–19" },
  { key: "20s", label: "20s", sub: "20–29" },
  { key: "30s", label: "30s", sub: "30–39" },
  { key: "40s", label: "40s", sub: "40–49" },
  { key: "50s+", label: "50s+", sub: "50 and up" },
];

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="p-4 border-b border-brand-border">
      <div className="flex items-center justify-between mb-3">
        <div className={SECTION_LABEL_CLS}>{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

function DataPending({ children }: { children: ReactNode }) {
  return (
    <div className="border border-dashed border-brand-border rounded-[10px] px-[13px] py-3 bg-brand-cream">
      <div className="text-[10px] font-semibold text-brand-muted mb-[5px]">Not enough data yet</div>
      <div className="text-[11.5px] text-brand-muted leading-[1.55]">{children}</div>
    </div>
  );
}

export const Route = createFileRoute("/product-detail/$id")({
  component: ProductPage,
  head: () => ({
    meta: [
      { title: "Product — Skintea" },
      {
        name: "description",
        content:
          "Real opinions from TikTok, Instagram and Reddit, summarized by AI.",
      },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap" },
    ],
  }),
});

const CONFIDENCE_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };

// Carousels show display rows only. Rows with any other source_query_type are tagged
// opinions (Reddit threads, TikTok product searches, Instagram comments) and must never
// render as a video or reel tile.
const isDisplayRow = (r: any) => r.source_query_type === "display_candidate";

// How an opinion row's stored text relates to what its author wrote. Checked row by row against the
// source datasets on 2026-09-14: these four types store the author's words unchanged; the three below store
// text Skintea edited (paraphrased, or trimmed with case and punctuation changed). Anything else: no claim.
const VERBATIM_QUOTE_TYPES = new Set(["product_search_comment", "reel_comment", "negative_search_reel_comment", "search_reel_comment"]);
const EDITED_QUOTE_TYPES = new Set(["plain_brand", "fan_subreddit", "product_specific_search"]);
const QUOTE_EXCERPT_MAX = 280;

// Image links (Reddit's preview/i/v hosts, imgur) are pictures, not words: they are removed on screen only, the stored
// text is unchanged (owner, 2026-10-01). A markdown link keeps its link text. Other links stay, because a sentence may
// point at them. A verbatim quote with a link removed is labelled an excerpt, since it is no longer exactly as written.
const IMAGE_LINK_HOSTS = String.raw`(?:preview\.redd\.it|i\.redd\.it|v\.redd\.it|(?:i\.)?imgur\.com)`;
const IMAGE_MD_LINK_RE = new RegExp(String.raw`!?\[([^\]]*)\]\(https?:\/\/${IMAGE_LINK_HOSTS}\/[^)\s]*\)`, "gi");
const IMAGE_BARE_LINK_RE = new RegExp(String.raw`https?:\/\/${IMAGE_LINK_HOSTS}\/\S*`, "gi");
function stripImageLinks(text: string): string {
  return text.replace(IMAGE_MD_LINK_RE, "$1").replace(IMAGE_BARE_LINK_RE, "").replace(/[ \t]+(\r?\n)/g, "$1");
}

// Render-only excerpt of a verbatim quote. Never shortens edited text, never touches what is stored. A long quote is
// excerpted from the sentence where the tagged product is discussed (see @/lib/quoteExcerpt), not from its opening.
function quoteDisplay(r: any, terms: string[] = []): { text: string; form: "verbatim" | "edited" | null; excerpted: boolean } {
  const stored = String(r?.content ?? "");
  const cleaned = stripImageLinks(stored);
  const linkRemoved = cleaned !== stored;
  const raw = cleaned.replace(/\s+/g, " ").trim();
  const form = VERBATIM_QUOTE_TYPES.has(r?.source_query_type) ? "verbatim" : EDITED_QUOTE_TYPES.has(r?.source_query_type) ? "edited" : null;
  if (form !== "verbatim" || raw.length <= QUOTE_EXCERPT_MAX) return { text: raw, form, excerpted: form === "verbatim" && linkRemoved };
  // Located on the text with its real line breaks, then whitespace-collapsed for display.
  const original = cleaned.trim();
  const start = excerptStart(original, terms);
  const lead = start > 0 ? "… " : "";
  const body = start > 0 ? original.slice(start).replace(/\s+/g, " ").trim() : raw;
  if (body.length <= QUOTE_EXCERPT_MAX) return { text: lead + body, form, excerpted: true };
  const head = body.slice(0, QUOTE_EXCERPT_MAX);
  const sentenceEnd = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  const cut = sentenceEnd >= QUOTE_EXCERPT_MAX - 120 ? sentenceEnd + 1 : head.lastIndexOf(" ") > 0 ? head.lastIndexOf(" ") : QUOTE_EXCERPT_MAX;
  // A cut at a sentence end keeps its full stop and gets a spaced ellipsis ("... day. …"); a cut mid-sentence
  // gets the ellipsis attached ("... the next…"). Never ".…".
  const kept = head.slice(0, cut).trim();
  return { text: lead + (/[.!?]$/.test(kept) ? kept + " …" : kept + "…"), form, excerpted: true };
}

function quoteFormLabel(form: "verbatim" | "edited" | null, excerpted: boolean): string | null {
  if (form === "verbatim") return excerpted ? "Excerpt, quoted as written" : "Quoted as written";
  if (form === "edited") return "Edited by Skintea";
  return null;
}

function sourceSiteName(url: string | null | undefined): string {
  if (!url) return "the source";
  if (url.includes("reddit.com")) return "Reddit";
  if (url.includes("instagram.com")) return "Instagram";
  if (url.includes("tiktok.com")) return "TikTok";
  return "the source";
}

const REDDIT_SENTIMENT_META: Record<string, { cls: string; label: string }> = {
  positive: { cls: "text-emerald-700", label: "Positive" },
  negative: { cls: "text-brand-crimson", label: "Negative" },
  mixed: { cls: "text-brand-muted", label: "Mixed" },
};

function subredditFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/r\/([^/]+)\//);
  return m ? m[1] : null;
}

function extractTikTokVideoId(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/video\/(\d+)/);
  return match ? match[1] : null;
}

// View counts are floored, never rounded up (1.96M shows as 1.9M). No count recorded means no count shown.
function formatViewCount(value: number | null | undefined): string | null {
  if (value == null) return null;
  if (value >= 1_000_000) return `${(Math.floor(value / 100_000) / 10).toString()}M`;
  if (value >= 1_000) return `${(Math.floor(value / 100) / 10).toString()}K`;
  return `${value}`;
}

// Stage 4: every rated item of this product, in any post, is one review (productReviews.ts). Looks keep their grid.
async function loadProductTea(productId: string) {
  const [reviewResult, linkedResult] = await Promise.all([
    (supabase as any).from("product_post_items")
      .select("post_id, position, verdict, how_long, is_pr, product_posts!inner(id, user_id, title, body, username, avatar_url, skin_type, created_at, kind, hidden_at)")
      .eq("product_id", productId).not("verdict", "is", null).is("product_posts.hidden_at", null).limit(500),
    supabase.from("product_post_items").select("post_id").eq("product_id", productId),
  ]);
  const posts: any[] = reviewResult.error ? [] : ((reviewResult.data ?? []) as any[]).map((row) => {
    const post = Array.isArray(row.product_posts) ? row.product_posts[0] : row.product_posts;
    return {
      postId: row.post_id as string, verdict: row.verdict as string | null, howLong: row.how_long as string | null, isPr: !!row.is_pr,
      skinType: post?.skin_type ?? null, createdAt: post?.created_at ?? "", userId: post?.user_id ?? null, title: post?.title ?? null,
      label: post?.title ? `From: ${post.title}` : null,
      byArtist: post?.kind === "A1",
      body: post?.body ?? "", username: post?.username ?? null, avatarUrl: post?.avatar_url ?? null,
    };
  });
  // Stage 5: a rated answer on a question is that member's review too, shown in the same list ("Answer to: …").
  const answerResult = await (supabase as any).from("product_post_comments")
    .select("id, post_id, user_id, content, verdict, created_at, product_posts!inner(id, title, kind, hidden_at)").is("product_posts.hidden_at", null)
    .eq("product_id", productId).is("parent_id", null).not("verdict", "is", null).eq("product_posts.kind", "D1").limit(500);
  const answerRows = (answerResult.error ? [] : answerResult.data ?? []) as any[];
  if (answerRows.length) {
    const authorIds = [...new Set(answerRows.map((row) => row.user_id as string))];
    const authors = await supabase.from("profiles").select("user_id, username, avatar_url, skin_type").in("user_id", authorIds);
    const byUser = new Map(((authors.data ?? []) as { user_id: string; username: string | null; avatar_url: string | null; skin_type: string | null }[]).map((row) => [row.user_id, row]));
    for (const row of answerRows) {
      const question = Array.isArray(row.product_posts) ? row.product_posts[0] : row.product_posts;
      const author = byUser.get(row.user_id);
      posts.push({
        postId: row.post_id, key: `answer:${row.id}`, verdict: row.verdict, howLong: null, isPr: false,
        skinType: author?.skin_type ?? null, createdAt: row.created_at, userId: row.user_id, title: question?.title ?? null,
        label: question?.title ? `Answer to: ${question.title}` : "Answer to a question",
        body: row.content ?? "", username: author?.username ?? null, avatarUrl: author?.avatar_url ?? null,
      });
    }
  }
  const linkedIds = [...new Set((linkedResult.data ?? []).map((row) => row.post_id))];
  let looks: any[] = [];
  let looksError = linkedResult.error ? "Couldn't load looks with this product." : null;
  if (!linkedResult.error && linkedIds.length) {
    const result = await (supabase as any).from("product_posts").select("*")
      .in("id", linkedIds).eq("post_type", "look-tea")
      .order("created_at", { ascending: false }).limit(24);
    if (result.error) looksError = "Couldn't load looks with this product.";
    // Only looks: own looks, guesses and recreations, and someone else's look link (a quote that joined a page).
    else looks = ((result.data ?? []) as any[]).filter((post) => ["B1", "A1", "A2", "B3"].includes(post.kind) || (post.kind === "quote" && post.page_id)).slice(0, 12);
  }
  const items: Record<string, LookTeaItem[]> = {};
  return { posts, looks, items, looksError, postsError: reviewResult.error ? "Couldn't load reviews of this product." : null };
}

function ProductPage() {
  const { id } = Route.useParams();
  const [pageTab, setPageTab] = useState<"product" | "tea">("product");
  const [teaPosts, setTeaPosts] = useState<any[]>([]);
  const [teaLooks, setTeaLooks] = useState<any[]>([]);
  // Blocks (2026-12-21): reviews and looks by people the viewer blocked are left out, counts included.
  const { userId: pageViewerId } = useSessionUser();
  const pageBlocked = useBlockedIds(pageViewerId);
  const blocksReady = blocksReadyFor(pageViewerId);
  const visibleTeaPosts = blocksReady ? teaPosts.filter((p: any) => !p.userId || !pageBlocked.has(p.userId)) : [];
  const visibleTeaLooks = blocksReady ? teaLooks.filter((l: any) => !l.user_id || !pageBlocked.has(l.user_id)) : [];
  const [teaItems, setTeaItems] = useState<Record<string, LookTeaItem[]>>({});
  const [teaLooksError, setTeaLooksError] = useState<string | null>(null);
  const [teaPostsError, setTeaPostsError] = useState<string | null>(null);
  const [teaReload, setTeaReload] = useState(0);
  const [teaFilter, setTeaFilter] = useState<string>("all");
  const [teaLoading, setTeaLoading] = useState(true);

  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { from?: string; postId?: string } | undefined;
  const fromPost = search?.from === "post";
  const fromPostId = search?.postId;
  const [userSkinType, setUserSkinType] = useState<string | null>(null);
  const [userAgeBracket, setUserAgeBracket] = useState<string | null>(null);
  const [productData, setProductData] = useState<any>(null);
  const [activeProduct, setActiveProduct] = useState<any>(null);
  const [shopButtons, setShopButtons] = useState<ShopButton[]>([]);
  const [shadeOptions, setShadeOptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isInShelf, setIsInShelf] = useState(false);
  const [shelving, setShelving] = useState(false);
  const [isInGift, setIsInGift] = useState(false);
  const [gifting, setGifting] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [socialReviews, setSocialReviews] = useState<any[]>([]);
  const [activeTikTokEmbed, setActiveTikTokEmbed] = useState<string | null>(null); // stores source_url
  const [tiktokThumbnails, setTiktokThumbnails] = useState<Record<string, string>>({});
  const [heroIndex, setHeroIndex] = useState(0);
  const [showAllIngredients, setShowAllIngredients] = useState(false);
  const [tab, setTab] = useState<"tiktok" | "instagram" | "reddit">("tiktok");
  const [skinType, setSkinType] = useState<SkinType | null>(null);

  useEffect(() => {
    setSkinType(readSkinType());
  }, []);

  useEffect(() => {
    if (!productData) return;
    const orFilter = productData.product_family_name
      ? `product_id.eq.${id},product_family_name.eq.${productData.product_family_name}`
      : `product_id.eq.${id}`;
    let query = (supabase as any)
      .from("social_review_tags")
      .select("*");
    if (productData.brand) {
      query = query.eq("brand", productData.brand);
    }
    query.or(orFilter).then(({ data }: any) => setSocialReviews(data ?? []));
  }, [id, productData]);

  useEffect(() => {
    if (!activeTikTokEmbed) return;
    const existing = document.getElementById("tiktok-embed-script");
    if (existing) {
      existing.remove();
    }
    const script = document.createElement("script");
    script.id = "tiktok-embed-script";
    script.async = true;
    script.src = "https://www.tiktok.com/embed.js";
    document.body.appendChild(script);
  }, [activeTikTokEmbed]);

  useEffect(() => {
    const urls = socialReviews.filter((r) => r.platform === "tiktok" && isDisplayRow(r) && r.source_url).map((r) => r.source_url as string);
    const toFetch = Array.from(new Set(urls)).filter((u) => !(u in tiktokThumbnails));
    if (toFetch.length === 0) return;
    toFetch.forEach(async (u) => {
      try {
        const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(u)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.thumbnail_url) {
          setTiktokThumbnails((prev) => ({ ...prev, [u]: data.thumbnail_url }));
        }
      } catch {
        // silently ignore — card falls back to the dark placeholder
      }
    });
  }, [socialReviews]);

  useEffect(() => {
    setHeroIndex(0);
  }, [activeProduct?.id]);

  useEffect(() => {
    let cancelled = false;
    setTeaLoading(true);
    loadProductTea(id)
      .then(({ posts, looks, items, looksError, postsError }) => {
        if (!cancelled) {
          setTeaPosts(posts);
          setTeaLooks(looks);
          setTeaItems(items);
          setTeaLooksError(looksError);
          setTeaPostsError(postsError);
          setTeaLoading(false);
        }
      }).catch(() => {
        if (!cancelled) {
          setTeaPostsError("Couldn't load posts about this product.");
          setTeaLooksError("Couldn't load looks with this product.");
          setTeaLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [id, teaReload]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id ?? null;
      setUserId(uid);
      if (!uid) return;
      (supabase as any).from("saved_products").select("id").eq("user_id", uid).eq("product_id", id).maybeSingle()
        .then(({ data: row }: any) => setIsSaved(!!row));
      // A product can sit on the shelf once per shade (2026-12-13), so this asks for any row, not a single one.
      (supabase as any).from("shelf_items").select("id").eq("user_id", uid).eq("product_id", id).limit(1)
        .then(({ data: rows }: any) => setIsInShelf(Array.isArray(rows) && rows.length > 0));
      (supabase as any).from("gift_wishlist").select("id").eq("user_id", uid).eq("product_id", id).maybeSingle()
        .then(({ data: row }: any) => setIsInGift(!!row));
    });
  }, [id]);

  useEffect(() => {
    // The latest explicit choice (a chip in search, or the last quiz) comes first; an older quiz result only fills
    // in when there is none, so a skin type picked in search is not overridden here (src/lib/skinPick.ts).
    const st = readSavedSkinType();
    setUserSkinType(st);
    try {
      if (st && !localStorage.getItem(SKIN_PICK_KEY)) localStorage.setItem(SKIN_PICK_KEY, st);
    } catch { /* storage blocked: nothing to keep */ }
    try {
      setUserAgeBracket(localStorage.getItem("skintea_age_bracket") || null);
    } catch { setUserAgeBracket(null); }
  }, []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("products")
        .select("id,name,brand,category,subcategory,product_type,description,image_url,image_urls,product_url,price,currency,skintea_score,product_family_name,shade_name,ingredients,key_ingredients")
        .eq("id", id)
        .single();
      if (!cancelled) {
        setProductData(data);
        setActiveProduct(data);
        if (data?.product_family_name && data?.brand) {
          const { data: siblings } = await supabase
            .from("products")
            .select("id,name,brand,category,subcategory,product_type,description,image_url,image_urls,product_url,price,currency,skintea_score,product_family_name,shade_name,ingredients,key_ingredients")
            .eq("product_family_name", data.product_family_name)
            .eq("brand", data.brand)
            .order("shade_name", { ascending: true });
          if (!cancelled) {
            setShadeOptions(siblings ?? []);
          }
        } else {
          setShadeOptions([]);
        }
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  // Shop buttons for the shade actually on screen.
  useEffect(() => {
    let cancelled = false;
    const productId = activeProduct?.id ?? null;
    if (!productId) { setShopButtons([]); return; }
    (async () => {
      const { retailers, links } = await fetchShopData(productId);
      if (cancelled) return;
      setShopButtons(
        buildShopButtons({
          retailers,
          links,
          brand: activeProduct?.brand ?? null,
          productName: activeProduct?.name ?? null,
          productUrl: activeProduct?.product_url ?? null,
          productPrice: activeProduct?.price ?? null,
        }),
      );
    })();
    return () => { cancelled = true; };
  }, [activeProduct?.id, activeProduct?.brand, activeProduct?.name, activeProduct?.product_url, activeProduct?.price]);

  const autoTabbedFor = useRef<string | null>(null);
  useEffect(() => {
    if (autoTabbedFor.current === id) return;
    if (socialReviews.length === 0) return;
    autoTabbedFor.current = id;
    const counts = {
      // Auto-tab counts display rows only (approved 2026-09-12; still raw, not deduped).
      tiktok: socialReviews.filter((r) => r.platform === "tiktok" && isDisplayRow(r)).length,
      instagram: socialReviews.filter((r) => r.platform === "instagram" && isDisplayRow(r)).length,
      reddit: socialReviews.filter((r) => r.platform === "reddit" && isOpinionRow(r)).length,
    };
    const best = (["tiktok", "instagram", "reddit"] as const).reduce(
      (a, b) => (counts[b] > counts[a] ? b : a),
      "tiktok" as const,
    );
    if (counts[best] > 0) setTab(best);
  }, [id, socialReviews]);

  // Title the tab with the product once the row is loaded, the same way the clinic and treatment pages do
  // (owner, 2026-10-01: full catalog name, "Name — Skintea"). The route's static head covers the load.
  useEffect(() => {
    if (typeof document === "undefined" || !productData?.name) return;
    document.title = `${productData.name} — Skintea`;
  }, [productData?.name]);



  if (loading) {
    return (
      <AppFrame fluid>
        <main className="min-h-screen bg-brand-cream flex items-center justify-center">
          <p className="text-xs text-brand-muted">Loading…</p>
        </main>
      </AppFrame>
    );
  }

  function showToast(msg: string) { setToast(msg); window.setTimeout(() => setToast(null), 2200); }

  async function handleShelfClick() {
    if (!userId) { navigate({ to: "/login" }); return; }
    if (shelving) return;
    setShelving(true);
    if (!isInShelf) {
      const { error } = await (supabase as any).from("shelf_items").insert({
        user_id: userId,
        product_id: id,
        product_name: productData?.name ?? "Product",
        brand: productData?.brand ?? null,
        category: productData?.subcategory ?? "Other",
        image_url: productData?.image_url ?? null,
        is_public: true,
      });
      if (!error) { setIsInShelf(true); showToast("Added to your shelf"); }
      else { showToast("Couldn't add to shelf"); }
    } else {
      const { error } = await (supabase as any).from("shelf_items").delete().eq("user_id", userId).eq("product_id", id);
      if (!error) { setIsInShelf(false); showToast("Removed from shelf"); }
      else { showToast("Couldn't remove from shelf"); }
    }
    setShelving(false);
  }
  async function handleGiftClick() {
    if (!userId) { navigate({ to: "/login" }); return; }
    if (gifting) return;
    setGifting(true);
    if (!isInGift) {
      const cat = productData?.category ?? "";
      const type = MAKEUP_CATEGORIES.has(cat) ? "makeup" : "skincare";
      const { error } = await (supabase as any).from("gift_wishlist").insert({
        user_id: userId,
        product_id: id,
        product_name: productData?.name ?? "Product",
        brand: productData?.brand ?? null,
        category: productData?.subcategory ?? null,
        emoji: null,
        image_url: productData?.image_url ?? null,
        affiliate_url: productData?.product_url ?? null,
        type,
        is_public: true,
      });
      if (!error) { setIsInGift(true); showToast("Added to Gift Me"); }
      else { showToast("Couldn't add to Gift Me"); }
    } else {
      const { error } = await (supabase as any).from("gift_wishlist").delete().eq("user_id", userId).eq("product_id", id);
      if (!error) { setIsInGift(false); showToast("Removed from Gift Me"); }
      else { showToast("Couldn't remove from Gift Me"); }
    }
    setGifting(false);
  }

  async function handleSaveToggle() {
    if (!userId) { navigate({ to: "/login" }); return; }
    if (saving) return;
    setSaving(true);
    if (!isSaved) {
      const { error } = await (supabase as any).from("saved_products").insert({ user_id: userId, product_id: id, created_at: new Date().toISOString() });
      if (!error) { setIsSaved(true); showToast("Saved! View in your profile"); }
      else { showToast("Couldn't save"); }
    } else {
      const { error } = await (supabase as any).from("saved_products").delete().eq("user_id", userId).eq("product_id", id);
      if (!error) { setIsSaved(false); showToast("Removed from saved"); }
      else { showToast("Couldn't remove from saved"); }
    }
    setSaving(false);
  }

  // Opinion scope. A shade page (a family with more than one SKU) fetches three kinds of
  // tagged row: tags about this shade, tags about other shades, and line-level tags that
  // name no shade. They are never summed into one unlabelled number:
  //   >= MIN_TAGGED tags about this shade -> the shade percentage
  //   else >= MIN_TAGGED tags on the line -> the line percentage, labelled as the line
  //   else                                -> the "not enough data yet" placeholder
  // A product with no shade family keeps every fetched row, as before.
  // MIN_TAGGED comes from @/lib/opinionAggregate — the floor lives in exactly one place.
  const isShadeLine = shadeOptions.length > 1;
  const lineName: string | null = productData?.product_family_name ?? null;
  const shadeId: string = activeProduct?.id ?? id;
  const shadeName: string | null = activeProduct?.shade_name ?? null;
  type Scope = "product" | "shade" | "line" | "none";
  const skuReviews = isShadeLine ? socialReviews.filter((r) => r.product_id === shadeId) : socialReviews;
  function pickScope(pred: (r: any) => boolean): { scope: Scope; rows: any[] } {
    const own = skuReviews.filter(pred);
    if (own.length >= MIN_TAGGED) return { scope: isShadeLine ? "shade" : "product", rows: own };
    if (isShadeLine) {
      const line = socialReviews.filter(pred);
      if (line.length >= MIN_TAGGED) return { scope: "line", rows: line };
    }
    return { scope: "none", rows: own };
  }
  function bucketPct(pred: (r: any) => boolean): { pct: number | null; scope: Scope; n: number; pos: number } {
    // Same rows and same floor as the headline: positive + negative + mixed.
    const { scope, rows } = pickScope((r) => pred(r) && isOpinionRow(r));
    // Below the floor we still count what we have: the count shows, the percentage does not
    // (owner decision, 2026-12-04).
    if (scope === "none") return { pct: null, scope, n: rows.length, pos: rows.filter((r) => r.sentiment === "positive").length };
    const agg = aggregate(rows);
    return { pct: agg.recommendPct, scope, n: rows.length, pos: agg.pos };
  }

  // One bar value, three states: a percentage with its count, a bare count below the floor,
  // or an em dash when the bucket holds no tagged opinions at all.
  function bucketValue(pct: number | null, n: number, pos: number, scope: Scope, cls: string) {
    if (pct !== null && pct !== undefined) {
      return <>{`${pct}%`}<span className={cls}>{pos} of {n}</span>{scope === "line" ? <span className={cls}>line</span> : null}</>;
    }
    if (n > 0) {
      return <>{`${pos} of ${n} recommend`}<span className={`${cls} whitespace-nowrap`}>% at {MIN_TAGGED}</span></>;
    }
    return <>—</>;
  }

  // Every bar percentage renders with its count ("90% · 9 of 10"): recommends over counted opinions, mixed included,
  // the same rows the percentage is computed from (owner, 2026-10-01).
  const skinTypePct: Record<string, number | null> = {};
  const skinTypeScope: Record<string, Scope> = {};
  const skinTypeCount: Record<string, { pos: number; n: number }> = {};
  for (const st of SKIN_ORDER) {
    const b = bucketPct((r) => String(r.skin_type).toLowerCase() === st);
    skinTypePct[st] = b.pct;
    skinTypeScope[st] = b.scope;
    skinTypeCount[st] = { pos: b.pos, n: b.n };
  }
  const anySkinPct = SKIN_ORDER.some((st) => skinTypePct[st] !== null);
  const anySkinCount = SKIN_ORDER.some((st) => skinTypeCount[st].n > 0);
  const ageBracketPct: Record<string, number | null> = {};
  const ageBracketScope: Record<string, Scope> = {};
  const ageBracketCount: Record<string, { pos: number; n: number }> = {};
  for (const a of AGE_ORDER) {
    const b = bucketPct((r) => String(r.age_bracket).toLowerCase() === a.key);
    ageBracketPct[a.key] = b.pct;
    ageBracketScope[a.key] = b.scope;
    ageBracketCount[a.key] = { pos: b.pos, n: b.n };
  }
  const anyAgePct = AGE_ORDER.some((a) => ageBracketPct[a.key] !== null);
  const anyAgeCount = AGE_ORDER.some((a) => ageBracketCount[a.key].n > 0);
  const anyLineBar = [...Object.values(skinTypeScope), ...Object.values(ageBracketScope)].some((s) => s === "line");

  const backTo = () => {
    if (fromPost && fromPostId) navigate({ to: "/tea-products/$postId", params: { postId: fromPostId } });
    else navigate({ to: "/products" });
  };

  const headline = pickScope(isOpinionRow);
  const opinionScope = headline.scope;
  const taggedReviews = headline.rows;
  const shadeTaggedCount = isShadeLine
    ? skuReviews.filter(isOpinionRow).length
    : null;
  const lineTaggedCount = socialReviews.filter(isOpinionRow).length;
  const headlineAgg = aggregate(taggedReviews);
  const posCount = headlineAgg.pos;
  const negCount = headlineAgg.neg;
  const mixedCount = headlineAgg.mix;
  const sentimentTotal = headlineAgg.total;
  const hasEnoughSentimentData = opinionScope !== "none";
  const majorityIsPositive = posCount >= negCount;
  const shares = opinionShares(posCount, negCount, mixedCount);
  const recommendPct = headlineAgg.recommendPct;
  const confidence = headlineAgg.confidence;
  // Terms that locate the tagged product inside a long quote: this page's product name for its own rows, plus the line name.
  const quoteTerms = (r: any) => excerptTerms(
    [r?.product_id && r.product_id === (activeProduct?.id ?? productData?.id) ? (activeProduct?.name ?? productData?.name) : null, r?.product_family_name ?? null],
    productData?.brand,
  );
  function topQuote(sentiment: string) {
    const matches = taggedReviews.filter((r) => r.sentiment === sentiment).sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0));
    return matches[0] ?? null;
  }
  const majorityQuote = topQuote(majorityIsPositive ? "positive" : "negative");
  const minorityQuote = topQuote(majorityIsPositive ? "negative" : "positive");
  const mixedQuote = topQuote("mixed");

  const redditScope: "line" | "own" = isShadeLine && opinionScope === "line" ? "line" : "own";
  const redditLineCount = socialReviews.filter(
    (r) => r.platform === "reddit" && isOpinionRow(r),
  ).length;
  // Six quotes (owner, 2026-09-17). The tab badge and the footer still count everything available.
  const REDDIT_DISPLAY_CAP = 6;
  const redditAll = (() => {
    // Same scope as the headline (patch 02): a shade page lists its own shade's quotes; it lists the
    // whole line's quotes only when the headline is showing the line, and says so below the list.
    const rows = (redditScope === "line" ? socialReviews : skuReviews).filter(
      (r) => r.platform === "reddit" && isOpinionRow(r),
    );
    const sorted = rows.sort((a, b) => {
      const ra = CONFIDENCE_RANK[String(a.confidence ?? "").toLowerCase()] ?? 0;
      const rb = CONFIDENCE_RANK[String(b.confidence ?? "").toLowerCase()] ?? 0;
      if (rb !== ra) return rb - ra;
      return new Date(b.tagged_at ?? 0).getTime() - new Date(a.tagged_at ?? 0).getTime();
    });
    const byQuote = new Map<string, any>();
    for (const r of sorted) {
      const raw = r.content;
      const key = raw && typeof raw === "string" && raw.trim().length > 0 ? raw.trim().toLowerCase() : r.id;
      if (!byQuote.has(key)) byQuote.set(key, r);
    }
    return Array.from(byQuote.values());
  })();
  // What renders is capped; the tab badge and the footer count everything available.
  const redditItems = redditAll.slice(0, REDDIT_DISPLAY_CAP);
  // With no Reddit quote for this product the tab is not offered at all (owner, 2026-09-17): an empty
  // box that says "still gathering" is one more thing to read for nothing. TikTok and Instagram keep
  // their own empty states, because their tabs are always offered.
  const socialTabs = (["tiktok", "instagram", "reddit"] as const).filter((t) => t !== "reddit" || redditAll.length > 0);
  // If the selected tab is not on offer (Reddit, hidden), fall back to the first one that is.
  const activeTab = socialTabs.includes(tab) ? tab : socialTabs[0];

  const tiktokRows = socialReviews.filter((r) => r.platform === "tiktok" && isDisplayRow(r));
  // One card per video, exactly as the grid renders it. The tab badge and the "posts collected"
  // line read this same list, so no count can disagree with what is on screen.
  const tiktokRowsDeduped = (() => {
    const map = new Map<string, typeof tiktokRows[number]>();
    for (const r of tiktokRows) {
      const key = r.source_url ?? r.id;
      const existing = map.get(key);
      if (!existing || (r.likes ?? 0) > (existing.likes ?? 0)) {
        map.set(key, r);
      }
    }
    return Array.from(map.values());
  })();
  const instagramRows = socialReviews.filter((r) => r.platform === "instagram" && isDisplayRow(r));
  const instagramRowsDeduped = (() => {
    const map = new Map<string, typeof instagramRows[number]>();
    for (const r of instagramRows) {
      const key = r.source_url ?? r.id;
      const existing = map.get(key);
      if (!existing || (r.views ?? 0) > (existing.views ?? 0)) {
        map.set(key, r);
      }
    }
    return Array.from(map.values()).sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  })();




  return (
    <AppFrame fluid>
      <main className="min-h-screen bg-brand-cream pt-[52px] pb-[120px]">
        {/* 1. Sticky top bar */}
        <div className="fixed top-0 left-0 right-0 z-50 bg-brand-cream border-b border-brand-border">
          <div className="mx-auto w-full max-w-[1280px] px-4 md:px-8 py-3 flex items-center justify-between">
            <button onClick={backTo} aria-label="Back" className="bg-transparent border-none p-0 text-brand-espresso cursor-pointer flex items-center gap-1.5 text-[13px] font-medium">
              <ArrowLeft size={16} />
              <span>{fromPost ? "Back" : "Products"}</span>
            </button>
            <Link to="/" className="no-underline leading-none">
              <span className="italic font-bold text-xl text-brand-espresso" style={{ fontFamily: "'Playfair Display', serif" }}>Skin</span>
              <span className="italic font-bold text-xl text-brand-crimson" style={{ fontFamily: "'Playfair Display', serif" }}>tea</span>
            </Link>
            <div className="w-10" />
          </div>
        </div>

        {/* 2. Product hero */}
        <div className="w-full relative">
          {(() => {
            const galleryImages = Array.isArray(activeProduct?.image_urls) && activeProduct.image_urls.length > 0
              ? activeProduct.image_urls.filter((u: any) => typeof u === "string" && u)
              : activeProduct?.image_url
              ? [activeProduct.image_url]
              : [];
            const showGallery = galleryImages.length > 1;
            return (
              <div className="w-full bg-brand-cream border-b border-brand-border flex items-center justify-center min-h-[260px] overflow-hidden relative">
                {galleryImages.length === 0 ? (
                  <div className="w-[100px] h-[140px] rounded-xl bg-brand-border" />
                ) : showGallery ? (
                  <div
                    key={activeProduct?.id}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const idx = Math.round(el.scrollLeft / el.clientWidth);
                      setHeroIndex(idx);
                    }}
                    className="flex w-full min-h-[260px] overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    {galleryImages.map((src: string, idx: number) => (
                      <div key={idx} className="w-full flex-[0_0_100%] snap-start flex items-center justify-center min-h-[260px]">
                        <img src={src} alt={`${activeProduct?.name ?? ""} ${idx + 1}`} className="block max-h-[240px] max-w-[80%] object-contain" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <img src={galleryImages[0]} alt={activeProduct?.name ?? ""} className="block max-h-[240px] max-w-[80%] object-contain" />
                )}
                {showGallery && (
                  <div className="absolute bottom-2.5 left-0 right-0 flex justify-center gap-1.5 z-10">
                    {galleryImages.map((_: string, idx: number) => (
                      <div
                        key={idx}
                        className={`w-1.5 h-1.5 rounded-full ${idx === heroIndex ? "bg-brand-crimson" : "bg-brand-espresso/25"}`}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          <div className="bg-brand-cream px-4 pt-3.5 pb-4 border-b border-brand-border">
            <div className="text-[11px] font-medium text-brand-muted mb-1">
              {activeProduct?.brand}{activeProduct?.category ? ` · ${activeProduct.category}` : ""}
            </div>
            <div className="text-xl font-semibold text-brand-espresso leading-[1.25]">
              {activeProduct?.name}
            </div>
            {(activeProduct?.product_type || activeProduct?.subcategory) && (
              <div className="text-xs text-brand-muted mt-1">{activeProduct.product_type || activeProduct.subcategory}</div>
            )}
            {shadeOptions.length > 1 && (
              <div className="flex gap-2 mt-2.5 overflow-x-auto pb-0.5">
                {shadeOptions.map((shade) => {
                  const selected = shade.id === activeProduct?.id;
                  return (
                    <button
                      key={shade.id}
                      onClick={() => setActiveProduct(shade)}
                      className={`flex-none bg-transparent rounded-[20px] px-3 py-[5px] text-[11px] cursor-pointer whitespace-nowrap border font-[inherit] ${
                        selected
                          ? "border-brand-crimson text-brand-crimson font-semibold"
                          : "border-brand-espresso text-brand-espresso font-medium"
                      }`}
                    >
                      {shade.shade_name ?? shade.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-brand-border bg-brand-cream">
          {(["product", "tea"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setPageTab(t)}
              className={`flex-1 py-[11px] bg-transparent cursor-pointer font-[inherit] text-[13px] border-b-2 ${
                pageTab === t
                  ? "border-brand-crimson text-brand-espresso font-semibold"
                  : "border-transparent text-brand-muted font-medium"
              }`}
            >
              {t === "product" ? "Product" : (
                <span>Tea {(() => { const count = sortReviews(visibleTeaPosts, userSkinType).length; return count > 0 ? <span className="text-[10px] text-brand-crimson font-semibold ml-[3px]">{count}</span> : null; })()}</span>
              )}
            </button>
          ))}
        </div>

        {pageTab === "tea" && (
          <TeaTab
            posts={teaPosts}
            looks={visibleTeaLooks}
            items={teaItems}
            loading={teaLoading}
            looksError={teaLooksError}
            postsError={teaPostsError}
            filter={teaFilter}
            setFilter={setTeaFilter}
            userSkinType={userSkinType}
            userId={userId}
            productId={id}
            onPostAdded={() => setTeaReload((value) => value + 1)}
            navigate={navigate}
          />
        )}

        {pageTab === "product" && (
        <>
        {/* 3. Stats row */}
        <div className="flex border-b border-brand-border">
          {[
            { val: hasEnoughSentimentData && recommendPct !== null ? `${recommendPct}%` : "—", label: opinionScope === "line" ? "Recommend (line)" : "Recommend" },
            { val: `${sentimentTotal}`, label: opinionScope === "line" ? "Line opinions" : isShadeLine ? "Shade opinions" : "Tagged opinions" },
            // No tagged opinions is not "Low confidence", it is no reading at all.
            { val: sentimentTotal > 0 ? confidence : "—", label: "Confidence" },
          ].map((s, i, arr) => (
            <div key={s.label} className={`flex-1 py-[13px] text-center ${i < arr.length - 1 ? "border-r border-brand-border" : ""}`}>
              <div className="text-[19px] font-semibold text-brand-espresso">{s.val}</div>
              <div className="text-[10px] text-brand-muted mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* 4. Price + the "Shop at" row: the product's own Shop link, then each retailer, in fixed
            order. A retailer with no per-product URL renders a search chip on that retailer,
            labelled "Search" (owner decision 2026-09-17). */}
        <div className="px-3.5 py-2.5 border-b border-brand-border">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-brand-espresso flex-none">
              {activeProduct?.price ? `$${activeProduct.price}` : "—"}
            </span>
          </div>
          <div className="flex items-center gap-2 mt-2.5 overflow-x-auto">
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-brand-crimson flex-none">Shop at</span>
            {shopButtons.map((b, i) => (
              <a
                key={b.retailerId}
                href={b.url}
                target="_blank"
                rel="sponsored noopener noreferrer"
                onClick={() =>
                  logOutboundClick({
                    productId: activeProduct?.id ?? id,
                    retailerId: b.retailerId,
                    userId,
                    linkType: b.linkType,
                    sourcePage: "product-detail",
                  })
                }
                className={`flex-none rounded-[20px] px-[13px] py-1.5 text-[11px] font-semibold flex items-center gap-1 no-underline whitespace-nowrap ${
                  i === 0
                    ? "bg-brand-espresso text-brand-cream"
                    : "bg-transparent text-brand-espresso border-[0.5px] border-brand-border"
                }`}
              >
                {b.name}
                {b.linkType === "search" && (
                  <span className="font-normal text-[9px] opacity-60">Search</span>
                )}
                {b.price !== null && <span className="font-normal">${b.price}</span>}
                <ExternalLink width={10} height={10} />
              </a>
            ))}
          </div>
          <div className="text-[10px] text-brand-muted mt-2 leading-[1.5]">
            Skintea may earn a commission from purchases. This never affects our ratings.{" "}
            <Link to="/disclosure" className="text-brand-crimson no-underline">Learn more</Link>
          </div>
        </div>

        {/* 5. What people say */}
        <Section title="What people say">
          {hasEnoughSentimentData ? (
            <>
              {opinionScope === "line" && (
                <div className="bg-brand-cream border border-brand-border rounded-[10px] px-[13px] py-2.5 mb-2.5">
                  <div className={SECTION_LABEL_CLS}>About the {lineName} line</div>
                  <div className="text-xs text-brand-espresso leading-[1.55] mt-1">
                    Not enough opinions name {shadeName ?? "this shade"} yet ({shadeTaggedCount} of {MIN_TAGGED} needed), so these numbers are for the whole line: {sentimentTotal} tagged opinions across every shade.
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  // `sentence` is a real tagged row or nothing. It never falls back to a written-here
                  // sentence: an empty quote slot is correct when no row carries that sentiment.
                  { label: majorityIsPositive ? "Recommend" : "Don't recommend", pct: majorityIsPositive ? shares.pos : shares.neg, n: majorityIsPositive ? posCount : negCount, barCls: "bg-brand-crimson", sentence: majorityQuote, wide: false },
                  { label: majorityIsPositive ? "Don't recommend" : "Recommend", pct: majorityIsPositive ? shares.neg : shares.pos, n: majorityIsPositive ? negCount : posCount, barCls: "bg-brand-crimson/40", sentence: minorityQuote, wide: false },
                  ...(mixedCount > 0
                    ? [{ label: "Mixed", pct: shares.mix, n: mixedCount, barCls: "bg-brand-espresso/30", sentence: mixedQuote, wide: true }]
                    : []),
                ].map((c) => (
                  <div key={c.label} className={`bg-card border border-brand-border rounded-xl p-3.5 ${c.wide ? "col-span-2" : ""}`}>
                    <div className="text-[11px] text-brand-muted mb-1">{c.label} <span className="text-[10px]">· {c.n} of {sentimentTotal}</span></div>
                    <div className="text-3xl font-semibold text-brand-espresso leading-none">{c.pct}%</div>
                    <div className="h-[3px] bg-brand-border rounded-sm my-2 overflow-hidden">
                      <div className={`h-full ${c.barCls}`} style={{ width: `${c.pct}%` }} />
                    </div>
                    {!c.sentence ? null : (() => {
                      const q = quoteDisplay(c.sentence, quoteTerms(c.sentence));
                      const formLabel = quoteFormLabel(q.form, q.excerpted);
                      return (
                        <div>
                          <div className="text-xs text-brand-espresso leading-[1.5]">{q.text}</div>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-1.5 text-[10px] text-brand-muted">
                            {formLabel && <span>{formLabel}</span>}
                            {c.sentence.source_url && (
                              <a href={c.sentence.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-[3px] underline">
                                {q.excerpted ? `Read on ${sourceSiteName(c.sentence.source_url)}` : `View on ${sourceSiteName(c.sentence.source_url)}`} <ExternalLink width={10} height={10} />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ))}
              </div>
              <div className="bg-brand-cream border border-brand-border rounded-[10px] px-[13px] py-2.5 mt-2.5">
                <div className="text-[10px] text-brand-muted font-semibold">Sample size</div>
                <div className="text-xs text-brand-espresso leading-[1.55] mt-1">
                  {opinionScope === "line"
                    ? <>Based on {sentimentTotal} tagged social posts about the {lineName} line{mixedCount > 0 ? ` (${mixedCount} mixed)` : ""}; {shadeTaggedCount} name {shadeName ?? "this shade"}.</>
                    : opinionScope === "shade"
                      ? <>Based on {sentimentTotal} tagged social posts about {shadeName ?? "this shade"}{mixedCount > 0 ? ` (${mixedCount} mixed)` : ""}.</>
                      : <>Based on {sentimentTotal} tagged social posts{mixedCount > 0 ? ` (${mixedCount} mixed)` : ""}.</>}
                  {" "}Early data — treat as directional, not definitive.
                </div>
              </div>
            </>
          ) : (
            <div className="bg-brand-cream border border-brand-border rounded-[10px] px-[13px] py-3.5">
              <div className="text-xs text-brand-espresso leading-[1.55]">Not enough tagged social data yet for {isShadeLine ? "this shade or its line" : "this product"}. Check back soon — we're actively collecting real reviews from TikTok, Instagram, and Reddit.</div>
            </div>
          )}
        </Section>

        {/* 6. Works for you */}
        <Section title="Works for you">
          <div className="text-[11px] text-brand-muted mb-3 pl-[11px]">Skin type</div>
          {SKIN_ORDER.map((key) => {
            const pct = skinTypePct[key];
            const has = pct !== null && pct !== undefined;
            const me = userSkinType === key;
            if (me) {
              return (
                <div key={key} className={`bg-brand-crimson/5 border border-brand-crimson rounded-[10px] px-3 py-2.5 mb-2 ${has ? "" : "opacity-55"}`}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2 text-brand-crimson font-semibold text-[13px]">
                      <span>{skinTypeLabel(key)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="bg-brand-crimson text-brand-cream text-[10px] px-2 py-0.5 rounded-[20px] font-medium">You</span>
                      <span className="text-brand-crimson font-semibold text-[13px]">{bucketValue(pct, skinTypeCount[key].n, skinTypeCount[key].pos, skinTypeScope[key], "font-normal text-[10px] ml-1")}</span>
                    </div>
                  </div>
                  <div className="h-1 bg-brand-crimson/10 rounded-[3px] overflow-hidden">
                    <div className="h-full bg-brand-crimson" style={{ width: `${has ? pct : 0}%` }} />
                  </div>
                </div>
              );
            }
            return (
              <div key={key} className={`px-3 py-2 ${has ? "" : "opacity-55"}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 text-brand-espresso text-xs">
                    <span>{skinTypeLabel(key)}</span>
                  </div>
                  <span className="text-brand-muted text-xs">{bucketValue(pct, skinTypeCount[key].n, skinTypeCount[key].pos, skinTypeScope[key], "text-[10px] ml-1")}</span>
                </div>
                <div className="h-1 bg-brand-border rounded-[3px] overflow-hidden">
                  <div className="h-full bg-brand-espresso/25" style={{ width: `${has ? pct : 0}%` }} />
                </div>
              </div>
            );
          })}
          {!anySkinPct && (
            <div className="mt-2.5">
              <DataPending>{anySkinCount
                ? `Percentages appear once a skin type has at least ${MIN_TAGGED} tagged opinions. Counts above are what we have so far.`
                : "This will show the % of people with each skin type who recommend this product. Needs at least 10 tagged posts per skin type — we're still collecting."}</DataPending>
            </div>
          )}
          <div className="h-px bg-brand-border my-4" />
          <div className="text-[11px] text-brand-muted mb-3">Age group</div>
          {AGE_ORDER.map((a) => {
            const pct = ageBracketPct[a.key];
            const has = pct !== null && pct !== undefined;
            const me = userAgeBracket === a.key;
            if (me) {
              return (
                <div key={a.key} className={`bg-brand-crimson/5 border border-brand-crimson rounded-[10px] px-3 py-2.5 mb-2 ${has ? "" : "opacity-55"}`}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="text-brand-crimson font-semibold text-[13px]">{a.label} <span className="text-brand-crimson font-normal text-[11px] ml-1">{a.sub}</span></div>
                    <div className="flex items-center gap-2">
                      <span className="bg-brand-crimson text-brand-cream text-[10px] px-2 py-0.5 rounded-[20px] font-medium">You</span>
                      <span className="text-brand-crimson font-semibold text-[13px]">{bucketValue(pct, ageBracketCount[a.key].n, ageBracketCount[a.key].pos, ageBracketScope[a.key], "font-normal text-[10px] ml-1")}</span>
                    </div>
                  </div>
                  <div className="h-1 bg-brand-crimson/10 rounded-[3px] overflow-hidden">
                    <div className="h-full bg-brand-crimson" style={{ width: `${has ? pct : 0}%` }} />
                  </div>
                </div>
              );
            }
            return (
              <div key={a.key} className={`px-3 py-2 ${has ? "" : "opacity-55"}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-brand-espresso text-xs">{a.label} <span className="text-brand-muted text-[11px] ml-1">{a.sub}</span></div>
                  <span className="text-brand-muted text-xs">{bucketValue(pct, ageBracketCount[a.key].n, ageBracketCount[a.key].pos, ageBracketScope[a.key], "text-[10px] ml-1")}</span>
                </div>
                <div className="h-1 bg-brand-border rounded-[3px] overflow-hidden">
                  <div className="h-full bg-brand-espresso/25" style={{ width: `${has ? pct : 0}%` }} />
                </div>
              </div>
            );
          })}
          {!anyAgePct && (
            <div className="mt-2.5">
              <DataPending>{anyAgeCount
                ? `Percentages appear once an age group has at least ${MIN_TAGGED} tagged opinions. Counts above are what we have so far.`
                : "This will show recommend rates by age group. Needs at least 10 tagged posts per age group — we're still collecting."}</DataPending>
            </div>
          )}
          {anyLineBar && (
            <div className="text-[10px] text-brand-muted italic mt-2.5">
              Bars marked “line” use opinions about the whole {lineName} line, because fewer than {MIN_TAGGED} name {shadeName ?? "this shade"}.
            </div>
          )}
        </Section>

        {/* "Is it for you?" was removed on 2026-09-16 (owner brief): it was fixed text with no data model, and driving it from
            the skin-type recommend shares would only restate the "Works for you" rows above as a yes/skip verdict at a
            cut-off, which those samples cannot carry. The rows show the same data with their counts. */}

        {/* 7b. For your skin type: ingredient flags. The section stays (sections rule); its verdicts are off until they are
            sourced. The old flags ("Fungal-acne safe", "May clog pores", ...) came from hand-written lists in
            ingredientFlags.ts with no recorded source (removed 2026-10-01, sourced-or-absent). */}
        {hasIngredientData(activeProduct?.ingredients) && (
          <Section title={skinType ? "For your skin type" : "Ingredients and your skin"}>
            <div className="text-xs text-brand-muted leading-[1.55]">
              Ingredient flags for each skin type are not sourced yet. They will be added only with a published dermatology
              source behind every flag.
            </div>
            <Link to="/quiz-result" className="mt-2 inline-block text-[11px] font-semibold text-brand-crimson no-underline">
              What the American Academy of Dermatology says about your skin type →
            </Link>
          </Section>
        )}

        {/* 8. Key ingredients */}
        <Section title="Key ingredients">
          {(() => {
            const keyList = ((activeProduct?.key_ingredients ?? []).filter((x: any) => typeof x === "string" && x.trim().length > 0) as string[]);
            const fullList = ((activeProduct?.ingredients ?? []).filter((x: any) => typeof x === "string" && x.trim().length > 0) as string[]);
            if (keyList.length === 0 && fullList.length === 0) {
              return <DataPending>This will show the full ingredient list, flagged green or red against your skin type. Ingredient data hasn't been added to the catalog yet.</DataPending>;
            }
            return (
              <div>
                {keyList.length > 0 && (
                  <div className={`flex flex-wrap gap-[7px] ${fullList.length > 0 ? "mb-2.5" : ""}`}>
                    {keyList.map((ing) => (
                      <span key={ing} className="bg-brand-cream text-brand-muted border border-brand-border text-xs px-3 py-[5px] rounded-[20px]">{ing}</span>
                    ))}
                  </div>
                )}
                {fullList.length > 0 && (
                  <>
                    <button
                      onClick={() => setShowAllIngredients((v) => !v)}
                      className="bg-transparent border-none p-0 text-brand-crimson text-xs font-semibold cursor-pointer font-[inherit] inline-flex items-center gap-1"
                    >
                      Full ingredient list {showAllIngredients ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                    {showAllIngredients && (
                      <div className="text-xs text-brand-espresso leading-[1.7] mt-2">
                        {fullList.join(", ")}
                      </div>
                    )}
                  </>
                )}
                <div className="text-[10px] text-brand-muted mt-2.5">Skin-type flagging coming once ingredient matching is built.</div>
              </div>
            );
          })()}
        </Section>

        {/* 9. What people are saying */}
        <Section title="What people are saying">
          <div className="flex">
            {socialTabs.map((t) => {
              const count = t === "tiktok" ? tiktokRowsDeduped.length : t === "instagram" ? instagramRowsDeduped.length : redditAll.length;
              const active = activeTab === t;
              const label = t === "tiktok" ? "TikTok" : t === "instagram" ? "Instagram" : "Reddit";
              return (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`flex-1 bg-transparent border-none border-b-2 py-2.5 text-xs cursor-pointer font-[inherit] ${
                    active ? "border-brand-crimson text-brand-espresso font-semibold" : "border-transparent text-brand-muted font-medium"
                  }`}
                >
                  <span>{label}</span>
                  {count > 0 && (
                    <span className="text-[10px] text-brand-crimson font-semibold ml-1">{count}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="border-b border-brand-border" />
          <div className="mt-3">
            {activeTab === "tiktok" && (
              tiktokRowsDeduped.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {(() => {
                    const list = tiktokRowsDeduped.map((r) => ({
                      // No handle recorded means no byline. Never a stand-in handle.
                      user: (r.author_handle ?? null) as string | null,
                      views: formatViewCount(r.views),
                      likes: r.likes ? `${r.likes}` : "—",
                      caption: r.content ?? "",
                      source_url: (r.source_url ?? null) as string | null,
                    }));

                    return list.map((t, i) => {
                      const thumb = t.source_url ? tiktokThumbnails[t.source_url] : undefined;
                      const card = (
                        <div className="rounded-xl overflow-hidden aspect-[9/16] relative" style={{ background: thumb ? `#1a2620 url(${thumb}) center/cover no-repeat` : "#1a2620" }}>
                          <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
                            <Play width={14} height={14} color="#fff" fill="#fff" />
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 px-2.5 py-2 bg-gradient-to-t from-black/85 to-transparent">
                            {t.user && <div className="text-[11px] font-semibold text-white">{t.user}</div>}
                            <div className="text-[9px] text-white/70 mt-0.5 leading-[1.3] overflow-hidden line-clamp-2">{t.caption}</div>
                            {t.views && <div className="text-[9px] text-white/50 mt-[3px]">{t.views} views</div>}
                          </div>
                        </div>
                      );
                      return t.source_url ? (
                        <button
                          key={`${t.source_url ?? t.user ?? "row"}-${i}`}
                          onClick={() => setActiveTikTokEmbed(t.source_url)}
                          className="no-underline border-none p-0 bg-none cursor-pointer block w-full"
                        >
                          {card}
                        </button>
                      ) : (
                        <div key={`${t.source_url ?? t.user ?? "row"}-${i}`}>{card}</div>
                      );
                    });
                  })()}
                </div>
              ) : (
                <DataPending>No TikTok videos collected for this product yet. We're still gathering them.</DataPending>
              )
            )}
            {activeTab === "instagram" && (
              instagramRowsDeduped.length > 0 ? (
                <div>
                  <div className="flex flex-row gap-2 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {instagramRowsDeduped.map((r) => {
                      const thumbUrl = r.thumbnail_path
                        ? supabase.storage.from("social-thumbnails").getPublicUrl(r.thumbnail_path).data.publicUrl
                        : null;
                      // Only disclosure values with a label in DISCLOSURE_LABELS render. An unmapped
                      // value shows nothing rather than leaking the raw enum string onto the tile.
                      const disclosureLabels = (Array.isArray(r.disclosure) ? (r.disclosure as string[]) : [])
                        .filter((d) => Boolean(DISCLOSURE_LABELS[d]));
                      const card = (
                        <div className="rounded-xl overflow-hidden aspect-[9/16] relative" style={{ background: thumbUrl ? `#1a2620 url(${thumbUrl}) center/cover no-repeat` : "#1a2620" }}>
                          <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
                            <Play width={14} height={14} color="#fff" fill="#fff" />
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 px-2.5 py-2 bg-gradient-to-t from-black/85 to-transparent">
                            {disclosureLabels.length > 0 && (
                              <div className="flex flex-wrap gap-[3px] mb-1">
                                {disclosureLabels.map((d) => (
                                  <span key={d} className="text-[8px] font-medium text-white bg-white/20 rounded-[3px] px-[5px] py-0.5 whitespace-nowrap">
                                    {DISCLOSURE_LABELS[d]}
                                  </span>
                                ))}
                              </div>
                            )}
                            {/* No handle recorded means no byline. Never a stand-in handle. */}
                            {r.author_handle && <div className="text-[11px] font-semibold text-white">{r.author_handle}</div>}
                            <div className="text-[9px] text-white/70 mt-0.5 leading-[1.3] overflow-hidden line-clamp-2">{r.content ?? ""}</div>
                            {formatViewCount(r.views) && <div className="text-[9px] text-white/50 mt-[3px]">{formatViewCount(r.views)} views</div>}
                          </div>
                        </div>
                      );
                      return r.source_url ? (
                        <a key={r.id} href={r.source_url} target="_blank" rel="noopener noreferrer" className="flex-[0_0_150px] snap-start no-underline">
                          {card}
                        </a>
                      ) : (
                        <div key={r.id} className="flex-[0_0_150px] snap-start">
                          {card}
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-[10px] text-brand-muted mt-2.5 leading-[1.4]">
                    {instagramRowsDeduped.length} reel{instagramRowsDeduped.length === 1 ? "" : "s"} showing this product. Includes brand and creator content.
                  </div>
                </div>
              ) : (
                <DataPending>No Instagram reels collected for this product yet. We're still gathering them.</DataPending>
              )
            )}
            {activeTab === "reddit" && (
              redditItems.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {redditItems.map((rv) => {
                    const sub = rv.subreddit ?? subredditFromUrl(rv.source_url);
                    const meta = REDDIT_SENTIMENT_META[rv.sentiment as string];
                    const skinLabel = rv.skin_type ? String(rv.skin_type) : null;
                    const q = quoteDisplay(rv, quoteTerms(rv));
                    const formLabel = quoteFormLabel(q.form, q.excerpted);
                    const card = (
                      <div className="bg-card border border-brand-border rounded-[10px] px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          {sub ? (
                            <span className={SECTION_LABEL_CLS}>r/{sub}</span>
                          ) : <span />}
                          {meta && (
                            <span className={`flex items-center gap-1 ${meta.cls}`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-current inline-block" />
                              <span className="text-[10px]">{meta.label}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-brand-espresso leading-[1.55] mt-1.5">{q.text}</div>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <span className="flex flex-wrap items-center gap-1.5">
                            {skinLabel && (
                              <span className="text-[10px] bg-brand-cream text-brand-muted border border-brand-border rounded-full px-2 py-0.5">
                                {skinLabel.charAt(0).toUpperCase() + skinLabel.slice(1)}
                              </span>
                            )}
                            {formLabel && <span className="text-[10px] text-brand-muted">{formLabel}</span>}
                          </span>
                          <span className="flex items-center gap-[3px] text-[10px] text-brand-muted shrink-0">
                            {q.excerpted ? "Read on Reddit" : "View on Reddit"} <ExternalLink width={10} height={10} />
                          </span>
                        </div>
                      </div>
                    );
                    return (
                      <a key={rv.id} href={rv.source_url} target="_blank" rel="noopener noreferrer" className="no-underline">
                        {card}
                      </a>
                    );
                  })}
                  <div className="text-[10px] text-brand-muted mt-0.5">
                    {redditAll.length > redditItems.length ? `${redditItems.length} of ${redditAll.length}` : redditItems.length} {redditAll.length === 1 ? "quote" : "quotes"}{redditScope === "line" ? ` about the ${lineName} line` : isShadeLine ? ` naming ${shadeName ?? "this shade"}` : ""} from Reddit threads. Each labelled quote says whether it is quoted as written or edited by Skintea; tap one to read the original.
                  </div>
                </div>
              ) : (
                <DataPending>{isShadeLine && redditLineCount > 0
                  ? `No Reddit quotes name ${shadeName ?? "this shade"} yet. ${redditLineCount} ${redditLineCount === 1 ? "is" : "are"} about the ${lineName} line, too few to show here.`
                  : "No Reddit threads tagged for this product yet. We're still gathering them."}</DataPending>
              )
            )}
          </div>
        </Section>

        {/* 10. Confidence strip */}
        {(tiktokRowsDeduped.length + instagramRowsDeduped.length > 0 || sentimentTotal > 0) && (
        <div className="px-4 py-3.5 bg-brand-cream border border-brand-border rounded-[10px] mx-4 mt-3 mb-2 flex items-center gap-2.5">
          {/* The badge grades the tagged opinions. With none, there is nothing to grade. */}
          {sentimentTotal > 0 && (
            <span className="bg-brand-crimson text-brand-cream text-[11px] font-semibold px-3 py-[3px] rounded-[20px]">{confidence}</span>
          )}
          <span className="text-[11px] text-brand-muted leading-[1.4]">
            {tiktokRowsDeduped.length + instagramRowsDeduped.length} TikTok and Instagram post{tiktokRowsDeduped.length + instagramRowsDeduped.length === 1 ? "" : "s"} collected; {sentimentTotal === 0 ? "no tagged opinions yet." : <>{sentimentTotal} tagged opinion{sentimentTotal === 1 ? "" : "s"} from TikTok, Instagram, and Reddit{opinionScope === "line" ? ` about the ${lineName} line` : opinionScope === "shade" ? ` about ${shadeName ?? "this shade"}` : isShadeLine ? ` naming ${shadeName ?? "this shade"}${lineTaggedCount > 0 ? ` (${lineTaggedCount} about the ${lineName} line, too few to show)` : ""}` : ""}</>}
          </span>
        </div>
        )}
        </>
        )}

        {toast && (
          <div className="fixed bottom-[90px] left-1/2 -translate-x-1/2 bg-brand-espresso text-brand-cream px-4 py-2.5 rounded-full text-[13px] font-medium z-[100] whitespace-nowrap shadow-lg">
            {toast}
          </div>
        )}

        {activeTikTokEmbed && (
          <div
            onClick={() => setActiveTikTokEmbed(null)}
            className="fixed inset-0 z-[200] flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.85)" }}
          >
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[340px] max-h-[85vh] overflow-y-auto rounded-xl bg-card">
              <div className="flex justify-end pt-2 px-2">
                <button
                  onClick={() => setActiveTikTokEmbed(null)}
                  className="bg-transparent border-none text-xl text-brand-espresso cursor-pointer p-1 leading-none"
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
              <blockquote
                className="tiktok-embed mx-auto"
                cite={activeTikTokEmbed}
                data-video-id={extractTikTokVideoId(activeTikTokEmbed) ?? undefined}
                style={{ maxWidth: 325, minWidth: 260 }}
              >
                <section></section>
              </blockquote>
            </div>
          </div>
        )}

        {/* 11. Bottom action bar */}
        <div className="fixed bottom-0 left-0 right-0 z-[60] bg-brand-cream border-t border-brand-border">
          <div className="mx-auto w-full max-w-[1280px] px-4 md:px-8 pt-3 pb-6 grid grid-cols-3 gap-2">
            <ActionBtn Icon={Layers} label={isInShelf ? "On shelf" : "Add to shelf"} onClick={handleShelfClick} active={isInShelf} disabled={shelving} />
            <ActionBtn Icon={Gift} label={isInGift ? "On Gift Me" : "Gift Me"} onClick={handleGiftClick} active={isInGift} disabled={gifting} />
            <ActionBtn Icon={Bookmark} label={isSaved ? "Saved" : "Save"} onClick={handleSaveToggle} active={isSaved} disabled={saving} />
          </div>
        </div>
      </main>
    </AppFrame>
  );
}

function ActionBtn({ Icon, label, onClick, active, disabled }: { Icon: ComponentType<{ size?: number }>; label: string; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex flex-col items-center gap-[3px] px-1 py-2.5 rounded-[10px] text-[11px] font-semibold font-[inherit] ${
        active ? "bg-brand-espresso text-brand-cream border-none" : "bg-transparent text-brand-espresso border border-brand-border"
      } ${disabled ? "opacity-60 cursor-default" : "cursor-pointer"}`}
    >
      <Icon size={16} />
      <span>{label}</span>
    </button>
  );
}

function TeaTab({
  posts, looks, loading, looksError, postsError, filter, setFilter, userSkinType, userId, productId, navigate,
}: {
  posts: any[];
  looks: any[];
  items: Record<string, LookTeaItem[]>;
  loading: boolean;
  looksError: string | null;
  postsError: string | null;
  filter: string;
  setFilter: (f: string) => void;
  userSkinType: string | null;
  userId: string | null;
  productId: string;
  onPostAdded: () => void;
  navigate: any;
}) {
  const skinTypes = ["oily", "sensitive", "combination", "normal", "dry"];
  // Stage 4: the viewer's skin type first, then the longest use, then the newest; Just got it is not a review.
  const { userId: viewerId } = useSessionUser();
  const blockedIds = useBlockedIds(viewerId);
  // Reviews by people the viewer blocked are not shown (2026-12-21).
  const reviews = blocksReadyFor(viewerId)
    ? sortReviews(posts as (ReviewRow & Record<string, any>)[], userSkinType).filter((r: any) => !r.userId || !blockedIds.has(r.userId))
    : [];
  const filtered = filter === "all" ? reviews : reviews.filter((p) => (p.skinType ?? "").toLowerCase() === filter);

  function formatDate(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diff < 86400) return "today";
    if (diff < 172800) return "yesterday";
    if (diff < 604800) return `${Math.floor(diff / 86400)} days ago`;
    if (diff < 2592000) return `${Math.floor(diff / 604800)} weeks ago`;
    return `${Math.floor(diff / 2592000)} months ago`;
  }

  return (
    <div>
      <section className="p-4 border-b border-brand-border">
        <h2 className="text-[13px] font-semibold text-brand-espresso mb-3">Looks with this product</h2>
        {loading || !blocksReadyFor(viewerId) ? <div role="status" className="text-[13px] text-brand-muted">Loading looks…</div>
          : looksError ? <div role="alert" className="text-[13px] text-brand-crimson">{looksError}</div>
          : looks.length === 0 ? <div className="text-[13px] text-brand-muted">No looks with this product yet.</div>
          : <div className="grid grid-cols-3 gap-2">
            {looks.map((look) => {
              const photoUrl = lookThumbnail(look, import.meta.env.VITE_SUPABASE_URL);
              return <Link key={look.id} to="/tea-products/$postId" params={{ postId: look.id }}
                aria-label={look.title ? `Open look: ${look.title}` : "Open look"}
                className="block aspect-[4/5] min-h-[44px] rounded-lg overflow-hidden bg-brand-border">
                {photoUrl ? <img src={photoUrl} alt={look.title || ""} loading="lazy" width={400} height={500} className="w-full h-full object-cover" />
                  : <LookTextTile title={look.title ?? null} />}
              </Link>;
            })}
          </div>}
      </section>

      <SimilarSection productId={productId} />

      <div className="px-4 py-3 border-b border-brand-border flex items-center justify-between">
        <span className="text-xs text-brand-muted">{blocksReadyFor(viewerId) && !loading ? `${reviews.length} ${reviews.length === 1 ? "review" : "reviews"} on Skintea` : "Reviews on Skintea"}</span>
        <a
          href={`/tea-products?review=${productId}`}
          onClick={(event) => { if (!userId) { event.preventDefault(); navigate({ to: "/login" }); } }}
          className="bg-brand-espresso text-brand-cream rounded-[20px] px-3.5 py-[7px] min-h-[44px] text-[13px] font-semibold flex items-center gap-1 no-underline"
        >
          Review this
        </a>
      </div>

      <div className="flex gap-1.5 px-4 py-2.5 border-b border-brand-border overflow-x-auto">
        {["all", ...skinTypes].map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`flex-none rounded-[20px] px-3 min-h-[44px] text-[11px] cursor-pointer font-[inherit] border ${
                active
                  ? "bg-brand-espresso text-brand-cream border-brand-espresso font-semibold"
                  : "bg-transparent text-brand-espresso border-brand-border font-normal"
              }`}
            >
              {f === "all" ? "All" : skinTypeLabel(f)}
            </button>
          );
        })}
      </div>

      {loading || !blocksReadyFor(viewerId) ? <div role="status" className="p-4 text-[13px] text-brand-muted">Loading reviews…</div>
        : postsError ? <div role="alert" className="p-4 text-[13px] text-brand-crimson">{postsError}</div>
        : filtered.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <div className="text-[13px] text-brand-muted">No reviews yet{filter !== "all" ? " from this skin type" : ""}.</div>
          <div className="text-xs text-brand-muted mt-1">Used it? Review it.</div>
        </div>
      ) : (
        <ul className="flex flex-col list-none m-0 p-0">
          {filtered.map((review) => {
            const skin = (review.skinType ?? "").toLowerCase();
            const label = skinTypeLabel(skin);
            const isUserType = !!userSkinType && skin === userSkinType.toLowerCase();
            const initials = (review.username ?? "U").replace("@", "").slice(0, 2).toUpperCase();
            const snippet = (review.body ?? "").trim();
            return (
              <li key={review.key ?? review.postId} className="border-b border-brand-border">
                <Link to="/tea-products/$postId" params={{ postId: review.postId }} className="block px-4 py-3.5 no-underline text-inherit">
                  <div className="flex items-center gap-2.5 mb-2">
                    <ReviewAvatar userId={review.userId} named={!!review.username} initials={initials} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[13px] font-semibold text-brand-espresso">{review.username ? `@${review.username}` : "Anonymous"}</span>
                        {label && (
                          <span className={`inline-flex items-center text-[10px] font-semibold px-[7px] py-0.5 rounded-[20px] ${isUserType ? "bg-brand-crimson/10 text-brand-crimson" : "bg-brand-border text-brand-espresso"}`}>{label}</span>
                        )}
                        {(review as any).byArtist && <span className="text-[10px] font-semibold px-[7px] py-0.5 rounded-[20px] bg-brand-border text-brand-espresso">Makeup artist</span>}
                      </div>
                      <div className="text-[11px] text-brand-muted mt-[3px]">{formatDate(review.createdAt)}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[12px] bg-brand-crimson/10 text-brand-crimson px-[9px] py-[3px] rounded-[20px] font-medium">{review.verdict}</span>
                    {review.howLong && <span className="text-[12px] text-brand-muted">{review.howLong}</span>}
                    {review.isPr && <span className="text-[11px] font-semibold text-brand-espresso border border-brand-border rounded px-1">PR</span>}
                  </div>
                  {review.label && <div className="mt-2 text-[13px] font-semibold text-brand-espresso leading-[1.3]">{review.label}</div>}
                  {snippet && <div className="mt-1 text-xs text-brand-espresso leading-[1.6] line-clamp-3">{snippet}</div>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Stage 4: "People say similar · N". Products posts marked similar, counted by post; Skintea never says "same". */
function SimilarSection({ productId }: { productId: string }) {
  const [rows, setRows] = useState<{ productId: string; name: string; brand: string | null; postIds: string[] }[] | null>(null);
  const [open, setOpen] = useState(false);
  const [openProduct, setOpenProduct] = useState<string | null>(null);
  const [titles, setTitles] = useState<Map<string, string | null>>(new Map());
  useEffect(() => {
    let alive = true;
    setRows(null);
    void (async () => {
      // Only visible posts count (stage 8): a hidden post never adds to "People say similar".
      const mine = await (supabase as any).from("product_post_items").select("post_id, product_posts!inner(hidden_at)")
        .eq("product_id", productId).is("product_posts.hidden_at", null).limit(1000);
      const postIds = [...new Set((mine.data ?? []).map((row: { post_id: string }) => row.post_id))];
      if (!postIds.length || mine.error) { if (alive) setRows([]); return; }
      const all = await (supabase as any).from("product_post_items").select("post_id, position, product_id, similar_to_position").in("post_id", postIds).limit(5000);
      if (!alive || all.error) { if (alive) setRows([]); return; }
      const pairs = similarProducts(productId, ((all.data ?? []) as any[]).map((row) => ({ postId: row.post_id, position: row.position, productId: row.product_id, similarToPosition: row.similar_to_position })));
      if (!pairs.length) { setRows([]); return; }
      const names = await supabase.from("products").select("id, name, brand").in("id", pairs.map((pair) => pair.productId));
      const byId = new Map(((names.data ?? []) as { id: string; name: string | null; brand: string | null }[]).map((row) => [row.id, row]));
      const postTitles = await (supabase as any).from("product_posts").select("id, title").in("id", [...new Set(pairs.flatMap((pair) => pair.postIds))]);
      if (!alive) return;
      setTitles(new Map(((postTitles.data ?? []) as { id: string; title: string | null }[]).map((row) => [row.id, row.title])));
      setRows(pairs.map((pair) => ({ ...pair, name: byId.get(pair.productId)?.name ?? "Product", brand: byId.get(pair.productId)?.brand ?? null })));
    })();
    return () => { alive = false; };
  }, [productId]);
  if (!rows || rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + row.postIds.length, 0);
  return (
    <section className="px-4 py-3 border-b border-brand-border" aria-label="People say similar">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="w-full min-h-[44px] flex items-center justify-between bg-transparent border-none p-0 cursor-pointer font-[inherit] text-left">
        <span className="text-[13px] font-semibold text-brand-espresso">People say similar · {total}</span>
        {open ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>
      {open && (
        <ul className="list-none m-0 p-0">
          {rows.map((row) => (
            <li key={row.productId} className="border-t border-brand-border">
              <div className="flex items-center gap-2 min-h-[44px]">
                <Link to="/product-detail/$id" params={{ id: row.productId }} className="flex-1 min-w-0 text-[13px] text-brand-espresso no-underline truncate">
                  {row.brand ? `${row.brand} ` : ""}{row.name}
                </Link>
                <button type="button" aria-expanded={openProduct === row.productId} onClick={() => setOpenProduct((current) => current === row.productId ? null : row.productId)} className="min-h-[44px] px-2 bg-transparent border-none text-[12px] text-brand-muted cursor-pointer font-[inherit]">
                  {row.postIds.length} {row.postIds.length === 1 ? "post" : "posts"}
                </button>
              </div>
              {openProduct === row.productId && (
                <ul className="list-none m-0 pl-3 pb-2">
                  {row.postIds.map((postId) => (
                    <li key={postId}><Link to="/tea-products/$postId" params={{ postId }} className="block min-h-[44px] py-2 text-[12px] text-brand-espresso">{titles.get(postId) ?? "A post on Skintea"}</Link></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-brand-muted mt-1 mb-0">From posts on Skintea that marked these as similar. Not the same product.</p>
    </section>
  );
}

// The reviewer's current profile photo (src/lib/currentAvatars.ts); unnamed reviews keep the initials.
function ReviewAvatar({ userId, named, initials }: { userId: string | null; named: boolean; initials: string }) {
  const url = useCurrentAvatar(userId, named);
  return url
    ? <img src={url} alt="" className="w-[38px] h-[38px] rounded-full object-cover shrink-0" />
    : <div className="w-[38px] h-[38px] rounded-full bg-brand-border flex items-center justify-center text-[13px] font-semibold text-brand-muted shrink-0">{initials}</div>;
}
