import { INVITE_ONLY_MESSAGE, isInviteOnlyError } from "@/lib/invites";
import * as React from "react";
import { createFileRoute, useNavigate, Outlet, useMatchRoute, useRouterState, Link } from "@tanstack/react-router";
import BottomNav from "@/components/BottomNav";
import Footer from "@/components/Footer";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { fetchOwnMakeupPro } from "@/lib/makeupPro";
import { useCurrentAvatar } from "@/lib/currentAvatars";
import { useIsMember } from "@/lib/invites";
import { useBlockedIds } from "@/lib/blocks";
import InviteOnlySheet from "@/components/InviteOnlySheet";
import { supabase } from "@/integrations/supabase/client";
import { X, Plus, Search } from "lucide-react";
import TalkPostCard, {
  BORDER, CAPTION, CARD_BORDER, CRIMSON, DISABLED, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE,
  TalkProductModule, TalkRoutineSteps,
} from "@/components/TalkPostCard";
import TalkVoteBlock from "@/components/TalkVoteBlock";
import LookTeaCard, { LOOK_ITEM_COLS, mapLookTeaItem, type LookTeaItem, type LookTeaItemRow } from "@/components/LookTeaCard";
import { profileHref } from "@/lib/talkAuthors";
import TalkQuoteBox from "@/components/TalkQuoteBox";
import { useQuotedPosts } from "@/lib/talkQuotes";
import { emptySplit, usePostVotes } from "@/lib/postVotes";
import { toast } from "sonner";
import { addLookItemsToShelf, ratedShelfSources, undoShelfAdds } from "@/lib/shelfFromPost";
import { classifyPost, productDepartment, showTipChip, type LinkOwner } from "@/lib/postKind";
import { cleanSimilar, syncRoutineOrder } from "@/lib/postRoutine";
import { canCreatePersonName, cleanCredits, cutWhole, CREDIT_ROLES, lookPageTitle, peopleForSearch, personNameKey, personSlug, splitPersonFromName, type CreditKey } from "@/lib/lookPage";
import { sourceUrlMatch } from "@/lib/postPages";
import { autoPageKindForQuote, existingPageLine, canCreatePageName, cleanPageName, connectionIsTip, connectionLine, pageNameKey, type ConnectionLine, type LookIntent, type TriedResult, parseConnectRequest } from "@/lib/postPages";
import PostConnectPicker, { type DraftConnection } from "@/components/PostConnectPicker";
import { insteadOfOptions, type InsteadOfOption } from "@/lib/postInsteadOf";
import { linkProblem, parsePostLink, LINK_OTHER_X_THREADS, LINK_UNSUPPORTED, PLATFORM_LABEL } from "@/lib/postLink";
import { SKIN_TYPES } from "@/lib/opinionAggregate";
import { useServerFn } from "@tanstack/react-start";
import { fetchPostLinkDetails, resolvePostLink } from "@/lib/postLinks.functions";
import { pinsAfterPhotoRemoved, shareLook, useLookSocial } from "@/lib/lookSocial";
import { normalizeHashtag } from "@/lib/lookSlots";
import { LOOK_INPUT, LookAddProducts, LookHashtagField, LookPickedList, LookRateProducts, type LookCandidate } from "@/components/LookComposerParts";
import TeaFeedGrid from "@/components/TeaFeedGrid";
import { cardVerdict, rankFeed } from "@/lib/teaFeed";
import { GRID_CHIPS, chipOf, matchesSearch, type GridChip } from "@/lib/teaGrid";
import { useTrendData } from "@/lib/useTrendData";
import { trendForSearch } from "@/lib/trends";
import { linkMediaRef } from "@/lib/postLink";
import { readAllPages } from "@/lib/pagedRead";
import { logFormStep } from "@/lib/postFormLog";
import { logPostAction } from "@/lib/postViewLog";
import { draftItemName, lookMissingRequirement, lookPickKey, orderBySlot, slotForProduct, type LookDraftItem, type LookProduct, type LookSlotKey } from "@/lib/lookSlots";

export const Route = createFileRoute("/tea-products")({
  head: () => ({
    meta: [
      { title: "Product Talk — Skintea" },
      { name: "description", content: "Spill the tea on the skincare products you actually use. Honest takes from your skin type." },
      { property: "og:title", content: "Product Talk — Skintea" },
      { property: "og:description", content: "Spill the tea on the skincare products you actually use." },
    ],
  }),
  component: TeaProductsPage,
});

/* ---------- Types & constants ---------- */

type TagKey =
  | "night-out"
  | "hot-tea"
  | "review"
  | "grwm"
  | "question"
  | "am-routine"
  | "makeup"
  | "glazed-skin"
  | "warned-you";
type PostType = "skin-tea" | "look-tea" | "spill";

/* An author is the signed-in profile behind the post and nothing else. There is
   no persona name or emoji generated from skin type — a post with no signed-in
   author renders with no name, not with an invented one. */

/* Filter and compose tags. The emoji they used to carry are gone: no emoji renders anywhere in the UI. */
const TAGS: { key: TagKey | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "night-out", label: "Night Out" },
  { key: "am-routine", label: "AM Routine" },
  { key: "hot-tea", label: "Hot Tea" },
  { key: "makeup", label: "Makeup" },
  { key: "glazed-skin", label: "Glazed Skin" },
  { key: "warned-you", label: "Warned You" },
];

export const TAG_LABEL: Record<TagKey, string> = {
  "night-out": "Night Out",
  "hot-tea": "Hot Tea",
  review: "Review",
  grwm: "GRWM",
  question: "Question",
  "am-routine": "AM Routine",
  makeup: "Makeup",
  "glazed-skin": "Glazed Skin",
  "warned-you": "Warned You",
};

/* "Warned You" is the one tag that is itself a warning, so it is the one that renders in crimson. */
const WARNING_TAGS = new Set<TagKey>(["warned-you"]);

const POST_TYPE_LABEL: Record<PostType, string> = {
  "skin-tea": "Skin Tea",
  "look-tea": "Look Tea",
  spill: "Spill",
};

/* The same four verdicts the product page's Post tea form offers, so one vocabulary fills
   product_posts.verdict wherever a post is written. "Wouldn't repurchase" is the negative one. */
import { NEGATIVE_VERDICTS, isCountedVerdict } from "@/lib/lookVerdicts";

export function verdictStamp(verdict: string | null | undefined): { label: string; tone: "positive" | "negative" } | null {
  const v = (verdict ?? "").trim();
  if (!isCountedVerdict(v)) return null;
  return { label: v, tone: NEGATIVE_VERDICTS.has(v) ? "negative" : "positive" };
}

type TaggedProduct = {
  id: string;
  name: string;
  brand: string;
  image?: string;
  shadeName?: string | null;
};

/** One row of public.product_posts, with the product it names joined in. */
export type ProductPost = {
  /** Stage 8: set when an admin hid the post; only its author and admins can read such a post. */
  hiddenAt?: string | null;
  id: string;
  productId: string | null;
  userId: string;
  /** profiles.username of the author. null when they have not set one — never invented. */
  authorUsername: string | null;
  /** profiles.avatar_url of the author at post time. */
  authorAvatarUrl: string | null;
  /** Quote tea: the Product Talk post this one quotes, or null. */
  quotedPostId: string | null;
  /** The one optional link on the post, already cleaned, and its platform. */
  linkUrl: string | null;
  linkPlatform: string | null;
  linkOwner: string | null;
  /** Read by the server from the original: author, title, stored cover and whether it is still up. */
  linkAuthor: string | null;
  linkTitle: string | null;
  linkCoverPath: string | null;
  linkStatus: string | null;
  /** product_posts.kind (classifyPost) and the stage 3b connection line, or null. */
  kind: string | null;
  /** The kind of page the post joined (look / tip), for the grid label of someone else's link. */
  pageKind: string | null;
  connection: ConnectionLine | null;
  /** The author's own skin type, read from their profile at post time. null when unknown. */
  skinType: string | null;
  headline: string | null;
  title: string | null;
  body: string;
  loved: string | null;
  photoUrls: string[];
  verdict: string | null;
  usageDuration: string | null;
  whenToUse: string | null;
  howMuch: string | null;
  watchOut: string | null;
  postType: PostType;
  tag: TagKey | null;
  hashtags: string[];
  steps: { num: number; label: string; product: string }[];
  createdAt: string;
  editedAt: string | null;
  product: TaggedProduct | null;
};

export const PRODUCT_POST_COLS =
  "id, product_id, user_id, username, avatar_url, skin_type, headline, title, body, loved, photo_urls, verdict, usage_duration, when_to_use, how_much, watch_out, post_type, tag, hashtags, steps, created_at, quoted_post_id, link_url, link_platform, link_owner, link_author, link_title, link_cover_path, link_status, kind, page_id, tried_post_id, tried_result, hidden_at, edited_at, page:post_pages!product_posts_page_id_fkey(id, kind, name), tried:tried_post_id(id, title, username), products(id, name, brand, image_url)";

export function mapProductPost(row: any): ProductPost {
  const p = row?.products ?? null;
  const rawSteps = Array.isArray(row?.steps) ? row.steps : [];
  return {
    id: row.id,
    hiddenAt: row.hidden_at ?? null,
    productId: row.product_id ?? null,
    userId: row.user_id,
    authorUsername: row.username ?? null,
    authorAvatarUrl: row.avatar_url ?? null,
    quotedPostId: row.quoted_post_id ?? null,
    linkUrl: row.link_url ?? null,
    linkPlatform: row.link_platform ?? null,
    linkOwner: row.link_owner ?? null,
    linkAuthor: row.link_author ?? null,
    linkTitle: row.link_title ?? null,
    linkCoverPath: row.link_cover_path ?? null,
    linkStatus: row.link_status ?? null,
    kind: row.kind ?? null,
    pageKind: ((Array.isArray(row.page) ? row.page[0] : row.page) ?? null)?.kind ?? null,
    connection: connectionLine({
      kind: row.kind ?? null,
      page: (Array.isArray(row.page) ? row.page[0] : row.page) ?? null,
      triedPost: (Array.isArray(row.tried) ? row.tried[0] : row.tried) ?? null,
      triedResult: row.tried_result ?? null,
    }),
    skinType: row.skin_type ?? null,
    headline: row.headline ?? null,
    title: row.title ?? null,
    body: row.body ?? "",
    loved: row.loved ?? null,
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls.filter((url: unknown): url is string => typeof url === "string") : [],
    verdict: row.verdict ?? null,
    usageDuration: row.usage_duration ?? null,
    whenToUse: row.when_to_use ?? null,
    howMuch: row.how_much ?? null,
    watchOut: row.watch_out ?? null,
    postType: (["skin-tea", "look-tea", "spill"] as const).includes(row.post_type) ? row.post_type : "spill",
    tag: row.tag ?? null,
    hashtags: Array.isArray(row.hashtags) ? row.hashtags : [],
    steps: rawSteps
      .filter((s: any) => s && typeof s.label === "string")
      .map((s: any, i: number) => ({ num: Number(s.num) || i + 1, label: String(s.label), product: String(s.product ?? "") })),
    createdAt: row.created_at,
    editedAt: row.edited_at ?? null,
    product: p ? { id: p.id, name: p.name, brand: p.brand ?? "", image: p.image_url ?? undefined } : null,
  };
}

// The one shared post form and its two product steps (2026-12-16). There is no type picker.
type ComposeStage = "look-tea" | "look-add" | "look-rate";

/* Compose-time detail fields are the poster's own words. Nothing is pre-filled:
   usage guidance the poster did not write would ship as their claim. */

/* The Skintea prompt banner was removed from Tea (Chi, 2026-12-21). */

/* ---------- Photo uploads ----------
   Photos upload to post-photos under the signed-in user's own folder. Object URLs are
   preview-only; only the bucket's public URL is ever written to product_posts. */

/* ---------- Viewer — the signed-in profile a new post belongs to ---------- */

export type ViewerProfile = {
  userId: string;
  username: string | null;
  avatarUrl: string | null;
  /** As stored on the profile ("Combination"). Never normalised into a guess, never invented. */
  skinType: string | null;
  /** 2026-12-20: turned on in the profile ("I do makeup professionally"); shows the client-work chip. */
  isMakeupPro: boolean;
};

function useViewerProfile(): { viewer: ViewerProfile | null; loaded: boolean; setViewerSkinType: (skinType: string) => void } {
  const [viewer, setViewer] = React.useState<ViewerProfile | null>(null);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;

    const load = async (userId: string | null) => {
      if (!userId) {
        if (!cancelled) { setViewer(null); setLoaded(true); }
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("username, avatar_url, skin_type")
        .eq("user_id", userId)
        .maybeSingle();
      const pro = await fetchOwnMakeupPro(userId);
      if (cancelled) return;
      if (error) console.error("viewer profile fetch failed", error);
      const row = data as { username: string | null; avatar_url: string | null; skin_type: string | null } | null;
      setViewer({
        userId,
        username: row?.username ?? null,
        avatarUrl: row?.avatar_url ?? null,
        skinType: row?.skin_type ?? null,
        isMakeupPro: pro === true,
      });
      setLoaded(true);
    };

    supabase.auth.getSession().then(({ data }) => { void load(data.session?.user?.id ?? null); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      void load(session?.user?.id ?? null);
    });
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  const setViewerSkinType = React.useCallback((skinType: string) => {
    setViewer((current) => (current ? { ...current, skinType } : current));
  }, []);
  return { viewer, loaded, setViewerSkinType };
}

const TEA_PAGE_SIZE = 60;
/** How many of the newest posts tea_feed ranks (it allows up to 2000). */
const TEA_FEED_CANDIDATES = 1000;
// Two mounts at the same moment (coming back to /tea inside the app) share one read instead of asking twice.
let teaFeedRead: { at: number; promise: Promise<{ data: any; error: any }> } | null = null;
function readTeaFeed(): Promise<{ data: any; error: any }> {
  const now = Date.now();
  if (teaFeedRead && now - teaFeedRead.at < 3000) return teaFeedRead.promise;
  const promise = Promise.resolve((supabase as any).rpc("tea_feed", { p_limit: TEA_FEED_CANDIDATES })) as Promise<{ data: any; error: any }>;
  teaFeedRead = { at: now, promise };
  return promise;
}

function useProductPosts() {
  const [posts, setPosts] = React.useState<ProductPost[]>([]);
  const [itemsByPost, setItemsByPost] = React.useState<Map<string, LookTeaItem[]>>(new Map());
  const [loading, setLoading] = React.useState(true);
  const [failed, setFailed] = React.useState(false);
  // Stage 2026-12-20: the Tea page keeps loading older posts as the viewer scrolls (it read only the newest 100).
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [moreFailed, setMoreFailed] = React.useState(false);
  const busy = React.useRef(false);
  const generation = React.useRef(0);

  // 2026-12-26: the order comes from tea_feed (recent heat, plus the member's taste; src/lib/teaFeed.ts). The ranked ids are
  // read once per visit and shown 60 at a time, so nothing repeats or is skipped while scores change. After the ranked list,
  // older posts follow newest first. If tea_feed cannot be read, the feed is simply newest first.
  const plan = React.useRef<{ ids: string[]; next: number; older: { createdAt: string; id: string } | null; olderMore: boolean }>({ ids: [], next: 0, older: null, olderMore: false });

  const readItems = React.useCallback(async (ids: string[]) => {
    const grouped = new Map<string, LookTeaItem[]>();
    if (!ids.length) return grouped;
    const { data: itemData, error: itemsError } = await supabase
      .from("product_post_items")
      .select(`${LOOK_ITEM_COLS}, post_id`)
      .in("post_id", ids)
      .order("position");
    if (itemsError) {
      // Items enrich a post; their failure never hides the post itself.
      console.error("product_post_items fetch failed", itemsError);
      return grouped;
    }
    const rows = (itemData ?? []) as unknown as (LookTeaItemRow & { post_id: string })[];
    for (const row of rows) {
      const items = grouped.get(row.post_id) ?? [];
      items.push(mapLookTeaItem(row));
      grouped.set(row.post_id, items);
    }
    return grouped;
  }, []);

  const fetchOlder = React.useCallback(async (before: { createdAt: string; id: string } | null) => {
    let query = (supabase as any)
      .from("product_posts")
      .select(PRODUCT_POST_COLS)
      .is("hidden_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(TEA_PAGE_SIZE);
    // Strictly older than the last post shown (ties on the same moment broken by id), so nothing repeats or is skipped.
    if (before) query = query.or(`created_at.lt."${before.createdAt}",and(created_at.eq."${before.createdAt}",id.lt.${before.id})`);
    const { data, error } = await query;
    if (error) return { error };
    const mappedPosts = ((data ?? []) as any[]).map(mapProductPost);
    const grouped = await readItems(mappedPosts.map((post) => post.id));
    const last = mappedPosts[mappedPosts.length - 1];
    plan.current.older = last ? { createdAt: last.createdAt, id: last.id } : before;
    plan.current.olderMore = mappedPosts.length === TEA_PAGE_SIZE;
    return { posts: mappedPosts, grouped, full: plan.current.olderMore };
  }, [readItems]);

  const fetchPage = React.useCallback(async () => {
    const current = plan.current;
    if (current.next >= current.ids.length) {
      if (!current.olderMore) return { posts: [] as ProductPost[], grouped: new Map<string, LookTeaItem[]>(), full: false };
      return fetchOlder(current.older);
    }
    const ids = current.ids.slice(current.next, current.next + TEA_PAGE_SIZE);
    const { data, error } = await (supabase as any).from("product_posts").select(PRODUCT_POST_COLS).is("hidden_at", null).in("id", ids);
    if (error) return { error };
    current.next += ids.length;
    const byId = new Map(((data ?? []) as any[]).map((row) => [row.id as string, mapProductPost(row)]));
    const mappedPosts = ids.map((id) => byId.get(id)).filter((post): post is ProductPost => !!post);
    const grouped = await readItems(mappedPosts.map((post) => post.id));
    return { posts: mappedPosts, grouped, full: current.next < current.ids.length || current.olderMore };
  }, [fetchOlder, readItems]);

  const load = React.useCallback(async () => {
    const gen = ++generation.current;
    const ranked = await readTeaFeed();
    if (gen !== generation.current) return;
    if (ranked.error) {
      console.error("tea_feed failed, showing newest first", ranked.error);
      plan.current = { ids: [], next: 0, older: null, olderMore: true };
    } else {
      const rows = ((ranked.data ?? []) as any[]).map((row) => ({ id: row.post_id as string, createdAt: row.created_at as string, hot: Number(row.hot) || 0, affinity: Number(row.affinity) || 0 }));
      const oldest = [...rows].sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1))[0];
      plan.current = {
        ids: rankFeed(rows), next: 0,
        older: oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null,
        // tea_feed ranks the newest posts only; when it returned a full list, older ones follow by date.
        olderMore: rows.length >= TEA_FEED_CANDIDATES,
      };
    }
    const res = await fetchPage();
    if (gen !== generation.current) return;
    if ("error" in res) {
      console.error("product_posts fetch failed", res.error);
      setFailed(true);
      setLoading(false);
      return;
    }
    setPosts(res.posts);
    setItemsByPost(res.grouped);
    setHasMore(res.full);
    setMoreFailed(false);
    setFailed(false);
    setLoading(false);
  }, [fetchPage]);

  const loadMore = React.useCallback(async () => {
    if (busy.current || !hasMore) return;
    busy.current = true;
    setLoadingMore(true);
    const gen = generation.current;
    const res = await fetchPage();
    busy.current = false;
    setLoadingMore(false);
    if (gen !== generation.current) return;
    if ("error" in res) { console.error("more product_posts failed", res.error); setMoreFailed(true); return; }
    setMoreFailed(false);
    setPosts((now) => {
      const seen = new Set(now.map((post) => post.id));
      return [...now, ...res.posts.filter((post) => !seen.has(post.id))];
    });
    setItemsByPost((now) => new Map([...now, ...res.grouped]));
    setHasMore(res.full);
  }, [fetchPage, hasMore]);

  React.useEffect(() => { void load(); }, [load]);
  return { posts, itemsByPost, loading, failed, reload: load, setPosts, hasMore, loadingMore, moreFailed, loadMore };
}

/** Calls `onVisible` when the element scrolls near the screen (the Tea page's "load older posts"). */
function LoadMoreSentinel({ onVisible, active }: { onVisible: () => void; active: boolean }) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || !active || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) onVisible(); }, { rootMargin: "600px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onVisible, active]);
  return <div ref={ref} aria-hidden="true" style={{ height: 1 }} />;
}

/* ---------- Page ---------- */

export function TeaProductsContent({ embedded = false }: { embedded?: boolean } = {}) {
  // Stage 6: the Tea page is a grid with a search box and the Makeup / Skincare / Spill chips (none picked = everything).
  const [activeChip, setActiveChip] = React.useState<GridChip | null>(null);
  const [search, setSearch] = React.useState("");
  // Stage 7: a search that names a trend (by name or alias) shows its page first, the same page the card links to.
  const trendData = useTrendData();
  const searchedTrend = search.trim() ? trendForSearch(search, trendData.trends, trendData.aliases, trendData.seasonKeys) : null;
  // Stage 9: a search naming a person shows their page first, like a trend.
  const [searchPeople, setSearchPeople] = React.useState<{ name: string; slug: string; looks: number }[]>([]);
  React.useEffect(() => {
    let alive = true;
    // A look counts only when it has a post this viewer can see (hidden posts are not readable by the public).
    void readAllPages<any>((from, to) => (supabase as any).from("people").select("name, slug, post_pages(id, product_posts(id))").is("post_pages.product_posts.hidden_at", null).order("name").order("id").range(from, to)).then((res) => {
      if (!alive || res.error) return;
      setSearchPeople(res.rows.map((row) => ({
        name: row.name, slug: row.slug,
        looks: ((row.post_pages ?? []) as any[]).filter((page) => (page.product_posts ?? []).length > 0).length,
      })));
    });
    return () => { alive = false; };
  }, []);
  const searchedPeople = search.trim() ? peopleForSearch(search, searchPeople) : [];
  const { posts, itemsByPost, loading, failed, reload, setPosts, hasMore, loadingMore, moreFailed, loadMore } = useProductPosts();
  const { viewer, loaded: viewerLoaded, setViewerSkinType } = useViewerProfile();
  // Founding Members (2026-12-21): a signed-in non-member sees the invite sheet instead of the post form.
  const isMember = useIsMember(viewer?.userId);
  const [memberOverride, setMemberOverride] = React.useState(false);
  const blockedIds = useBlockedIds(viewer?.userId);
  const canPost = isMember !== false || memberOverride; // unknown: let the form open; the database still refuses a non-member
  // Stage 3b: "I tried this" / "Guess the products" on a look or tip page opens the sheet already linked.
  const [composeConnection, setComposeConnection] = React.useState<{ connection: DraftConnection; intent: LookIntent } | null>(null);
  const [composeProduct, setComposeProduct] = React.useState<LookProduct | null>(null);
  const [composeTag, setComposeTag] = React.useState<string | null>(null);
  const navigate = useNavigate();
  const [composeOpen, setComposeOpen] = React.useState(false);
  const [composePrompt, setComposePrompt] = React.useState<string | undefined>();
  // Quote tea: the post the composer is quoting, or null for an ordinary post.
  const [quoteTarget, setQuoteTarget] = React.useState<string | null>(null);
  const [rowError, setRowError] = React.useState<string | null>(null);
  const [savedIds, setSavedIds] = React.useState<Set<string>>(new Set());
  const [savingIds, setSavingIds] = React.useState<Set<string>>(new Set());
  const [saveErrors, setSaveErrors] = React.useState<Record<string, string>>({});
  // Fire and comment totals for the look cards on screen, plus the reader's own fires.
  const lookIds = React.useMemo(
    () => posts.filter((post) => post.postType === "look-tea" || post.photoUrls.length > 0).map((post) => post.id),
    [posts],
  );
  const { counts: lookCounts, fired: firedIds, toggleFire } = useLookSocial(lookIds, viewer?.userId ?? null);

  // A reader manages only their own saved product posts. Signed-out saves go to login.
  React.useEffect(() => {
    const userId = viewer?.userId;
    if (!userId) { setSavedIds(new Set()); return; }
    let alive = true;
    void (async () => {
      const { data } = await supabase
        .from("saved_posts")
        .select("post_id")
        .eq("user_id", userId)
        .eq("post_type", "product");
      if (alive) setSavedIds(new Set(((data ?? []) as { post_id: string }[]).map((row) => row.post_id)));
    })();
    return () => { alive = false; };
  }, [viewer?.userId]);

  async function toggleSave(postId: string) {
    const userId = viewer?.userId;
    if (!userId) { void navigate({ to: "/login" }); return; }
    if (savingIds.has(postId)) return;
    const wasSaved = savedIds.has(postId);
    setSaveErrors((prev) => {
      const next = { ...prev };
      delete next[postId];
      return next;
    });
    setSavingIds((prev) => new Set(prev).add(postId));
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (wasSaved) next.delete(postId); else next.add(postId);
      return next;
    });

    const { error } = wasSaved
      ? await supabase.from("saved_posts").delete().eq("user_id", userId).eq("post_id", postId).eq("post_type", "product")
      : await supabase.from("saved_posts").insert({ user_id: userId, post_id: postId, post_type: "product" });

    if (error) {
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) next.add(postId); else next.delete(postId);
        return next;
      });
      setSaveErrors((prev) => ({ ...prev, [postId]: wasSaved ? "Couldn't remove from saved. Try again." : "Couldn't save. Try again." }));
    }
    setSavingIds((prev) => {
      const next = new Set(prev);
      next.delete(postId);
      return next;
    });
  }

  // One RPC for every post on screen. The 20-vote floor is applied inside post_vote_split, so a
  // closed split arrives with its percentages already absent rather than hidden here.
  const postIds = React.useMemo(() => posts.map((p) => p.id), [posts]);
  const { splits, myVotes, vote, error: voteError } = usePostVotes("product", postIds, viewer?.userId ?? null);
  const quotedIds = React.useMemo(() => posts.map((p) => p.quotedPostId).filter((v): v is string => !!v), [posts]);
  const { quoted, loaded: quotedLoaded } = useQuotedPosts("product", quotedIds, viewer?.userId ?? null);

  const filtered = React.useMemo(() => posts.filter((post) => {
    const items = itemsByPost.get(post.id) ?? [];
    if (activeChip && chipOf(post.kind, items.map((item) => ({ productId: item.product_id, category: item.products?.category ?? null, subcategory: item.products?.subcategory ?? null, slot: item.slot }))) !== activeChip) return false;
    return matchesSearch({
      title: post.title, body: post.body, hashtags: post.hashtags, username: post.authorUsername, pageName: post.connection?.label ?? null,
      products: items.map((item) => ({ name: item.products?.name ?? item.free_name, brand: item.products?.brand ?? null })),
    }, search);
  }), [posts, itemsByPost, activeChip, search]);

  // A signed-out visitor goes to /login rather than being shown a form that cannot write.
  const openCompose = (prompt?: string) => {
    // Before the viewer has loaded, a tap is ignored rather than sent to sign in (a signed-in member was bounced).
    if (!viewerLoaded) return;
    if (!viewer) { void navigate({ to: "/login" }); return; }
    setComposePrompt(prompt);
    setQuoteTarget(null);
    setComposeConnection(null);
    setComposeProduct(null);
    setComposeTag(null);
    setComposeOpen(true);
  };

  // Quote tea: a new post of your own, carrying the quoted post's id.
  const openQuote = (postId: string) => {
    if (!viewer) { void navigate({ to: "/login" }); return; }
    setComposePrompt(undefined);
    setQuoteTarget(postId);
    setComposeConnection(null);
    setComposeProduct(null);
    setComposeTag(null);
    setComposeOpen(true);
  };

  async function deletePost(postId: string) {
    if (!viewer) return;
    if (!window.confirm("Delete this post? It is removed for everyone and cannot be undone.")) return;
    setRowError(null);
    const { error, count } = await (supabase as any)
      .from("product_posts").delete({ count: "exact" }).eq("id", postId).eq("user_id", viewer.userId);
    if (error || count === 0) {
      setRowError(error ? `Couldn't delete: ${error.message}` : "Couldn't delete this post.");
      return;
    }
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }

  // The feed is posts and nothing else. Prompt cards are never spliced in — an
  // injected card is not something anyone posted.
  const hasFeed = filtered.length > 0;

  return (
    <div style={{ background: WARM_WHITE, fontFamily: SANS }} className="min-h-screen">
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      <div className="mx-auto max-w-[480px] pb-32">
        {/* Tag filter bar.
            Sticks under the /tea header rather than fighting it: the header
            publishes its own height as --tea-header-h and sits at a higher
            z-index, and the fallback of 0px is the standalone route. */}
        <div
          className="sticky"
          style={{
            background: WARM_WHITE,
            borderBottom: CARD_BORDER,
            top: "var(--tea-header-h, 0px)",
            zIndex: 20,
          }}
        >
          <div className="px-4 pt-3">
            <label htmlFor="tea-search" className="sr-only">Search Tea</label>
            <div style={{ display: "flex", alignItems: "center", gap: 8, border: CARD_BORDER, borderRadius: 999, background: "#fff", padding: "0 14px", minHeight: 44 }}>
              <Search size={16} color={CAPTION} aria-hidden="true" />
              <input id="tea-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search looks, products, people"
                style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 16, fontFamily: SANS, color: ESPRESSO }} />
            </div>
          </div>
          <div role="group" aria-label="Filter" className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3">
            {(["All", ...GRID_CHIPS] as const).map((chip) => {
              // All is the same as no chip picked (Chi, 2026-12-21).
              const active = chip === "All" ? activeChip === null : activeChip === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveChip(chip === "All" || active ? null : chip)}
                  className="whitespace-nowrap rounded-full"
                  style={{
                    minHeight: 44,
                    padding: "0 16px",
                    fontSize: 13,
                    fontWeight: 500,
                    background: active ? ESPRESSO : WARM_WHITE,
                    color: active ? WARM_WHITE : ESPRESSO,
                    border: `1px solid ${active ? ESPRESSO : BORDER}`,
                    fontFamily: SANS,
                    cursor: "pointer",
                  }}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>

        {/* Feed */}
        <section className="px-4 pt-4 mb-3.5">
          {rowError && <p style={{ fontSize: 13, color: CRIMSON, marginBottom: 10 }}>{rowError}</p>}
          {searchedPeople.map((person) => (
            <Link key={person.slug} to="/people/$slug" params={{ slug: person.slug }}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 52, marginBottom: 10, padding: "0 14px", border: CARD_BORDER, borderRadius: 12, background: "#fff", color: ESPRESSO, textDecoration: "none", fontFamily: SANS }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <span style={{ fontSize: 11, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: CRIMSON, marginRight: 8 }}>Looks</span>
                <span style={{ fontFamily: "Georgia, serif", fontSize: 16 }}>{person.name}</span>
              </span>
              <span style={{ flexShrink: 0, fontSize: 13, color: CAPTION }}>{person.looks} {person.looks === 1 ? "look" : "looks"} ›</span>
            </Link>
          ))}
          {searchedTrend && (
            <Link to="/trends/$slug" params={{ slug: searchedTrend.slug }}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 52, marginBottom: 10, padding: "0 14px", border: CARD_BORDER, borderRadius: 12, background: "#fff", color: ESPRESSO, textDecoration: "none", fontFamily: SANS }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <span style={{ fontSize: 11, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: CRIMSON, marginRight: 8 }}>Trend</span>
                <span style={{ fontFamily: "Georgia, serif", fontSize: 16 }}>{searchedTrend.name}</span>
              </span>
              <span style={{ flexShrink: 0, fontSize: 13, color: CAPTION }}>{searchedTrend.postCount} {searchedTrend.postCount === 1 ? "post" : "posts"} ›</span>
            </Link>
          )}
          {loading ? (
            <div style={{ background: "#fff", border: CARD_BORDER, borderRadius: 12, padding: 24, textAlign: "center", fontSize: 13, color: CAPTION }}>
              Loading…
            </div>
          ) : failed ? (
            <div style={{ background: "#fff", border: CARD_BORDER, borderRadius: 12, padding: 24, textAlign: "center", fontSize: 13, color: CAPTION }}>
              Couldn't load product talk. Reload to try again.
            </div>
          ) : !hasFeed ? (
            <div style={{ background: "#fff", border: CARD_BORDER, borderRadius: 12, padding: 24, textAlign: "center", fontSize: 13, color: CAPTION }}>
              {posts.length === 0 ? "No product talk yet. Be the first to post." : hasMore ? "Looking through older posts…" : "No posts match."}
            </div>
          ) : null}
          {hasFeed && (
            <TeaFeedGrid
              label="Tea posts"
              viewerSkinType={viewer?.skinType ?? null}
              complete={!hasMore}
              posts={filtered.filter((post) => !blockedIds.has(post.userId)).map((post) => ({
                id: post.id, userId: post.userId, kind: post.kind, title: post.title, body: post.body, photoUrls: post.photoUrls,
                linkCoverPath: post.linkCoverPath, linkStatus: post.linkStatus, linkPlatform: post.linkPlatform,
                pageKind: post.pageKind, username: post.authorUsername, skinType: post.skinType,
                verdict: cardVerdict(post.verdict, (itemsByPost.get(post.id) ?? []).map((item) => item.verdict)),
                comments: lookCounts.get(post.id)?.comments ?? null,
              }))}
            />
          )}
          {/* Older posts load as the viewer nears the end; with a chip or a search on, it keeps going until matches show. */}
          {!loading && !failed && hasMore && <LoadMoreSentinel onVisible={() => void loadMore()} active={!loadingMore && !moreFailed} />}
          {loadingMore && <p style={{ textAlign: "center", fontSize: 13, color: CAPTION, margin: "12px 0" }}>Loading more…</p>}
          {moreFailed && (
            <button type="button" onClick={() => void loadMore()}
              style={{ display: "block", margin: "12px auto", minHeight: 44, padding: "0 16px", border: CARD_BORDER, borderRadius: 999, background: "#fff", color: ESPRESSO, fontSize: 13, cursor: "pointer" }}>
              Couldn't load more. Try again
            </button>
          )}
        </section>
      </div>

      {/* Floating Spill the tea button.
          BottomNav is md:hidden, so the 72px clearance is a mobile-only offset;
          on desktop the button drops to the bottom edge instead of floating
          above a bar that is not there. */}
      <button
        onClick={() => openCompose()}
        className="fixed bottom-[72px] md:bottom-6"
        style={{
          left: "50%",
          transform: "translateX(-50%)",
          background: CRIMSON,
          color: WARM_WHITE,
          fontSize: 14,
          fontWeight: 500,
          borderRadius: 999,
          minHeight: 44,
          padding: "0 28px",
          border: "none",
          zIndex: 40,
          cursor: "pointer",
          fontFamily: SANS,
        }}
      >
        Spill the tea
      </button>

      <ConnectFromUrl
        ready={viewerLoaded}
        signedIn={!!viewer}
        onOpen={(preset) => { setComposePrompt(undefined); setQuoteTarget(null); setComposeConnection(preset); setComposeProduct(null); setComposeTag(null); setComposeOpen(true); }}
        onReview={(product) => { setComposePrompt(undefined); setQuoteTarget(null); setComposeConnection(null); setComposeProduct(product); setComposeTag(null); setComposeOpen(true); }}
        onTag={(tag) => { setComposePrompt(undefined); setQuoteTarget(null); setComposeConnection(null); setComposeProduct(null); setComposeTag(tag); setComposeOpen(true); }}
      />
      {viewer && composeOpen && isMember === false && !memberOverride && (
        <InviteOnlySheet userId={viewer.userId} onClose={() => setComposeOpen(false)} onJoined={() => setMemberOverride(true)} />
      )}
      {/* Compose sheet */}
      {viewer && (
        <ComposeSheet
          open={composeOpen && canPost}
          onOpenChange={(next) => { setComposeOpen(next); if (!next) setComposeTag(null); }}
          promptContext={composePrompt}
          quotedPostId={quoteTarget}
          viewer={viewer}
          onSkinTypeSaved={setViewerSkinType}
          onLinkDetails={() => { void reload(); }}
          onPosted={() => { setComposeOpen(false); setComposeConnection(null); setComposeProduct(null); setComposeTag(null); void reload(); setActiveChip(null); setSearch(""); }}
          initialConnection={composeConnection}
          initialProduct={composeProduct}
          initialHashtag={composeTag}
        />
      )}
      {!embedded && <Footer navSpacer />}
        {!embedded && <BottomNav />}
    </div>
  );
}

/** Reads ?connect=…&intent=… once, looks up the page or tip post name, opens the sheet and clears the address. */
function ConnectFromUrl({ ready, signedIn, onOpen, onReview, onTag }: {
  /** Stage 7: ?tag=<hashtag> from a trend page's "I tried this". */
  onTag: (hashtag: string) => void;
  ready: boolean;
  signedIn: boolean;
  onOpen: (preset: { connection: DraftConnection; intent: LookIntent }) => void;
  /** Stage 4: ?review=<product id> from a product page's "Review this". */
  onReview: (product: LookProduct) => void;
}) {
  const navigate = useNavigate();
  const done = React.useRef(false);
  React.useEffect(() => {
    if (!ready || done.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const request = parseConnectRequest(params.get("connect"), params.get("intent"));
    const reviewId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.get("review") ?? "") ? params.get("review") : null;
    const tag = normalizeHashtag(params.get("tag") ?? "");
    if (!request && !reviewId && !tag) return;
    done.current = true;
    if (!signedIn) { void navigate({ to: "/login" }); return; }
    params.delete("connect");
    params.delete("intent");
    params.delete("review");
    params.delete("tag");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
    void (async () => {
      if (!request && !reviewId && tag) { onTag(tag); return; }
      if (!request && reviewId) {
        const { data } = await supabase.from("products")
          .select("id, name, brand, image_url, shade_name, product_family_name, category, subcategory").eq("id", reviewId).maybeSingle();
        const row = data as { id: string; name: string; brand: string | null; image_url: string | null; shade_name: string | null; product_family_name: string | null; category: string | null; subcategory: string | null } | null;
        if (row) onReview({ id: row.id, name: row.name, brand: row.brand ?? "", image: row.image_url, shadeName: row.shade_name, familyName: row.product_family_name, category: row.category, subcategory: row.subcategory });
        return;
      }
      if (!request) return;
      if (request.target === "tippost") {
        const { data } = await (supabase as any).from("product_posts").select("id, title").eq("id", request.id).eq("kind", "C5").maybeSingle();
        if (data) onOpen({ connection: { type: "tip-post", postId: data.id, name: data.title?.trim() || "Untitled tip" }, intent: "tried" });
        return;
      }
      const { data } = await (supabase as any).from("post_pages").select("id, kind, name").eq("id", request.id).eq("kind", request.target).maybeSingle();
      if (data) onOpen({ connection: { type: "page", pageId: data.id, kind: data.kind, name: data.name }, intent: request.intent });
    })();
  }, [ready, signedIn, navigate, onOpen, onReview, onTag]);
  return null;
}

function TeaProductsPage() {
  const matchRoute = useMatchRoute();
  // While a post is opening, the address is already the post's; the feed is not drawn (or read) again behind it.
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isChild = !!matchRoute({ to: "/tea-products/$postId" }) || !!matchRoute({ to: "/tea-products/$postId", pending: true }) || /^\/tea-products\/[^/]+/.test(pathname);
  if (isChild) return <Outlet />;
  return <TeaProductsContent />;
}

/* ---------- Post card ---------- */

export function ProductPostCard({
  post, items = [], isOwn, onOpen, onDelete, voteBlock = null, quotedBox = null, onQuote,
  saved = false, onSave, saveError = null,
}: {
  post: ProductPost;
  items?: LookTeaItem[];
  isOwn: boolean;
  onOpen?: () => void;
  onDelete?: () => void;
  voteBlock?: React.ReactNode;
  /** The post this one quotes, already rendered as a TalkQuoteBox. */
  quotedBox?: React.ReactNode;
  /** Opens the composer quoting this post. Without it the action is disabled and says where quoting works. */
  onQuote?: () => void;
  saved?: boolean;
  onSave?: () => void;
  saveError?: string | null;
}) {
  const tagLabel = post.tag ? TAG_LABEL[post.tag] : null;
  const authorAvatarUrl = useCurrentAvatar(post.userId, !!post.authorUsername);
  const hasRoutine = post.steps.length > 0;
  const singleItem = items.length === 1 ? items[0] : null;
  const productMeta = [
    post.usageDuration ? `used ${post.usageDuration}` : null,
    singleItem?.is_pr ? "PR" : null,
  ].filter((part): part is string => Boolean(part)).join(" · ") || null;

  return (
    <TalkPostCard
      authorName={post.authorUsername}
      authorAvatarUrl={authorAvatarUrl}
      authorHref={post.authorUsername ? profileHref(post.authorUsername) : null}
      isOwn={isOwn}
      skinType={post.skinType}
      createdAt={post.createdAt}
      typeLabel={{
        text: tagLabel ?? POST_TYPE_LABEL[post.postType],
        warning: !!post.tag && WARNING_TAGS.has(post.tag),
      }}
      subject={post.product?.name ?? null}
      verdict={verdictStamp(post.verdict)}
      hook={post.headline}
      body={post.body}
      loved={post.loved}
      watchOut={post.watchOut}
      quoted={quotedBox}
      onOpen={onOpen}
      module={
        <>
          {post.product && (
            <TalkProductModule
              name={post.product.name}
              brand={post.product.brand}
              imageUrl={post.product.image}
              meta={productMeta}
            />
          )}
          {hasRoutine && <TalkRoutineSteps steps={post.steps} total={post.steps.length} />}
          {post.hashtags.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 13, color: CAPTION }}>{post.hashtags.join("  ")}</div>
          )}
        </>
      }
      details={[
        { label: "When to use", value: post.whenToUse ?? "" },
        { label: "How much", value: post.howMuch ?? "" },
      ]}
      voteBlock={voteBlock}
      reply={{ key: "Reply", label: "Reply", disabled: true, title: "Replies open when commenting does" }}
      quote={onQuote
        ? { key: "Quote", label: "Quote", onClick: onQuote, title: "Quote this post in a post of your own" }
        : { key: "Quote", label: "Quote", disabled: true, title: "Open Product Talk to quote this post" }}
      save={{ key: "Save", active: saved, onClick: onSave, disabled: !onSave, title: onSave ? (saved ? "Saved" : "Save") : "Saving is available from the Product Talk feed" }}
      error={saveError}
      share={{
        key: "Share",
        title: "Copy a link to this post",
        onClick: () => {
          const url = `${window.location.origin}/tea-products/${post.id}`;
          void navigator.clipboard?.writeText(url).catch(() => {});
        },
      }}
      onDelete={isOwn && onDelete ? onDelete : undefined}
    />
  );
}

/* ---------- Compose sheet ---------- */

/* Top-level helper components for ComposeSheet.
   Extracted out so React doesn't recreate them on every render,
   which would unmount inputs on every keystroke. */

const FIELD_LABEL: React.CSSProperties = {
  fontSize: 13, fontWeight: 500, color: CAPTION, textTransform: "uppercase",
  letterSpacing: "0.08em", marginBottom: 8,
};

const INPUT_STYLE: React.CSSProperties = {
  width: "100%", background: "#fff", border: CARD_BORDER, borderRadius: 10,
  padding: "11px 13px", fontSize: 13, color: ESPRESSO, outline: "none",
  fontFamily: SANS, boxSizing: "border-box", minHeight: 44,
};

/* The tag the post is filed under is the one the poster picks here — the feed's
   tag bar files it nowhere else. Picking none is allowed; the post then only
   shows under "All". */
type ComposePhoto = {
  id: string;
  previewUrl: string;
  publicUrl: string;
  blob: Blob;
};

async function composePhotoJpeg(file: File): Promise<Blob> {
  let image: ImageBitmap | HTMLImageElement;
  let objectUrl: string | null = null;
  try {
    try {
      image = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      objectUrl = URL.createObjectURL(file);
      const fallback = new Image();
      await new Promise<void>((resolve, reject) => {
        fallback.onload = () => resolve();
        fallback.onerror = () => reject(new Error("Couldn't read that photo. Try a JPG or PNG."));
        fallback.src = objectUrl!;
      });
      image = fallback;
    }
    try {
      const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
      const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
      if (!width || !height) throw new Error("Couldn't read that photo. Try a JPG or PNG.");
      const scale = Math.min(1, 1600 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Couldn't read that photo. Try a JPG or PNG.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Couldn't read that photo. Try a JPG or PNG.")), "image/jpeg", 0.85);
      });
    } finally {
      if (!(image instanceof HTMLImageElement)) image.close();
    }
  } catch {
    throw new Error("Couldn't read that photo. Try a JPG or PNG.");
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function removeComposePhotoObject(path: string) {
  void supabase.storage.from("post-photos").remove([path]).then(() => {}, () => {});
}

type LookItem = LookDraftItem;

function PhotoUploadField({
  label, required = false, showRequirement = true, photos, max, uploading, error, onFiles, onRemove, renderMain,
}: {
  label: string;
  required?: boolean;
  showRequirement?: boolean;
  photos: ComposePhoto[];
  max: number;
  uploading: boolean;
  error: string | null;
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  renderMain?: (photo: ComposePhoto) => React.ReactNode;
}) {
  const inputId = React.useId();
  const full = photos.length >= max;
  return (
    <div style={{ marginBottom: 14 }}>
      <label htmlFor={inputId} style={{ ...FIELD_LABEL, display: "block" }}>
        {label}{showRequirement ? (required ? " — required" : " — optional") : ""}
      </label>
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        disabled={uploading || (full && max > 1)}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.currentTarget.value = "";
          if (files.length) onFiles(files);
        }}
        style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden", clipPath: "inset(50%)" }}
      />
      <label
        htmlFor={inputId}
        aria-disabled={uploading || (full && max > 1)}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, background: NEUTRAL_FILL, borderRadius: 999, minHeight: 44, padding: "0 16px", fontSize: 13, color: ESPRESSO, cursor: uploading || (full && max > 1) ? "not-allowed" : "pointer", fontFamily: SANS }}
      >
        <Plus size={14} color={ESPRESSO} /> {photos.length ? (max === 1 ? "Replace photo" : "Add photos") : "Choose photo"}{max > 1 ? ` (${photos.length}/${max})` : ""}
      </label>
      {uploading && <div role="status" style={{ marginTop: 8, fontSize: 13, color: CAPTION }}>Uploading…</div>}
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: CRIMSON }}>{error}</div>}
      {renderMain && photos[0] ? renderMain(photos[0]) : (
        photos.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 10 }}>
            {photos.map((photo, index) => (
              <div key={photo.id} style={{ position: "relative", borderRadius: 10, overflow: "hidden", border: CARD_BORDER }}>
                <img src={photo.previewUrl} alt={`Selected upload ${index + 1}`} style={{ display: "block", width: "100%", aspectRatio: "1", objectFit: "cover" }} />
                <button
                  type="button"
                  onClick={() => onRemove(photo.id)}
                  aria-label={`Remove photo ${index + 1}`}
                  style={{ position: "absolute", top: 4, right: 4, minWidth: 44, minHeight: 44, border: "none", borderRadius: "50%", background: WARM_WHITE, color: ESPRESSO, cursor: "pointer" }}
                >
                  <X size={16} style={{ margin: "auto" }} />
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

/* A member without a username posts without a name. The composer says so before they post and points at the
   place a username is set; it never blocks posting. */
function UsernamePrompt({ warnDraft = false }: { warnDraft?: boolean }) {
  return (
    <div role="note" style={{ background: "#fff", border: `1px solid ${CRIMSON}`, borderRadius: 10, padding: "8px 12px", marginBottom: 14, fontSize: 13, color: ESPRESSO, lineHeight: 1.5 }}>
      You have no username yet, so your post will show without a name.
      {warnDraft ? " Leaving this form clears what you have filled in." : ""}{" "}
      <Link to="/skin-profile" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, color: CRIMSON, fontWeight: 500 }}>
        Set a username on your profile
      </Link>
    </div>
  );
}

function ComposeSheet({
  open, onOpenChange, promptContext, quotedPostId = null, viewer, onSkinTypeSaved, onPosted, onLinkDetails, initialConnection = null, initialProduct = null, initialHashtag = null,
}: {
  /** Stage 3b: the page or tip the sheet opens connected to ("I tried this" on a page), or null. */
  initialConnection?: { connection: DraftConnection; intent: LookIntent } | null;
  /** Stage 4: "Review this" on a product page opens the sheet with that product already picked. */
  initialProduct?: LookProduct | null;
  /** Stage 7: a trend's hashtag, preset when opened from a trend page. */
  initialHashtag?: string | null;
  open: boolean;
  onOpenChange: (b: boolean) => void;
  promptContext?: string;
  /** Quote tea: the post this new post quotes. Written to quoted_post_id; the database checks it exists. */
  quotedPostId?: string | null;
  viewer: ViewerProfile;
  /** The form saved a skin type to the viewer's profile. */
  onSkinTypeSaved: (skinType: string) => void;
  onPosted: () => void;
  /** The server finished reading the new post's link; the feed can show its cover. */
  onLinkDetails: () => void;
}) {
  const { quoted: quotedMap, loaded: quotedLoaded } = useQuotedPosts("product", quotedPostId ? [quotedPostId] : [], viewer.userId);
  const quotePreview = quotedPostId ? (
    <div style={{ marginBottom: 14 }}>
      <div style={FIELD_LABEL}>Quoting</div>
      <TalkQuoteBox quoted={quotedMap.get(quotedPostId) ?? null} loaded={quotedLoaded} />
    </div>
  ) : null;
  const [stage, setStage] = React.useState<ComposeStage>("look-tea");
  const [text, setText] = React.useState("");
  const [hashtags, setHashtags] = React.useState<string[]>([]);
  // The one optional link: what was typed, and the one-tap answer to whose post it is.
  const [linkInput, setLinkInput] = React.useState("");
  const [linkOwner, setLinkOwner] = React.useState<LinkOwner | null>(null);
  const [isTip, setIsTip] = React.useState(false);
  // 2026-12-20: a makeup professional's own work on a client (A1); the chip shows only for them.
  const [clientWork, setClientWork] = React.useState(false);
  // "In this order" (stage 3a): the routine's draft item ids in order, or null when the poster has not turned it on.
  const [routineOrderRaw, setRoutineOrder] = React.useState<string[] | null>(null);
  // Stage 3b: what an own post is connected to (a look page, a tip page or an own tip post), and how.
  const [connection, setConnection] = React.useState<DraftConnection | null>(null);
  const [lookIntent, setLookIntent] = React.useState<LookIntent>("tried");
  const [triedResult, setTriedResult] = React.useState<TriedResult | null>(null);
  // Stage 9: on someone else's look link, whose look it is, when / where, and the team credits as the caption says.
  const [lookPerson, setLookPerson] = React.useState("");
  const [lookOccasion, setLookOccasion] = React.useState("");
  const [credits, setCredits] = React.useState<Record<CreditKey, string>>({ makeup: "", hair: "", styling: "" });
  const [creditsOpen, setCreditsOpen] = React.useState(false);
  const [people, setPeople] = React.useState<{ id: string; name: string; name_key: string; looks: number }[]>([]);
  const fetchLinkDetails = useServerFn(fetchPostLinkDetails);
  const resolveLink = useServerFn(resolvePostLink);
  // One random id per opening of the form, for the opened → rating → posted counts (no person, no content).
  const formSession = React.useRef<string>("");
  const ratedLogged = React.useRef(false);
  const [skinSaving, setSkinSaving] = React.useState(false);
  const [skinError, setSkinError] = React.useState<string | null>(null);
  const [photos, setPhotos] = React.useState<ComposePhoto[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [lookTitle, setLookTitle] = React.useState("");
  const [lookItems, setLookItems] = React.useState<LookItem[]>([]);
  // "Reached the rating step" = the form holds a product to rate, whichever way it got there (Add products, or a
  // product page's "Review this", which rates on the main form).
  React.useEffect(() => {
    if (!open || ratedLogged.current || lookItems.length === 0 || !formSession.current) return;
    ratedLogged.current = true;
    logFormStep(formSession.current, "rate");
  }, [open, lookItems.length]);
  const [selectedLookItemId, setSelectedLookItemId] = React.useState<string | null>(null);
  // Which of the look's photos the composer is showing; number pins are placed on this one.
  const [activeLookPhoto, setActiveLookPhoto] = React.useState(0);
  // Set when the "Add products" steps hand back to the form, so it returns to the product list instead of the top.
  const returnToProducts = React.useRef(false);
  // Slot order (Skincare first); a product's number on the photos is its place in this list.
  const orderedLookItems = React.useMemo(() => orderBySlot(lookItems), [lookItems]);
  // Stage 3a: the Skincare-department products that "In this order" can hold, the routine kept in step with them,
  // and the Similar links with any link to a removed product or any chain dropped.
  const routineEligibleIds = React.useMemo(() => orderedLookItems
    .filter((item) => productDepartment({ category: item.product?.category ?? null, subcategory: item.product?.subcategory ?? null, slot: item.slot, typed: !item.product }) === "Skincare")
    .map((item) => item.id), [orderedLookItems]);
  const routineOrder = React.useMemo(() => syncRoutineOrder(routineOrderRaw, routineEligibleIds), [routineOrderRaw, routineEligibleIds]);
  const similarClean = React.useMemo(() => cleanSimilar(orderedLookItems.map((item) => ({ ...item, similarTo: item.similarTo ?? null }))), [orderedLookItems]);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const photosRef = React.useRef<ComposePhoto[]>([]);
  const uploadedPaths = React.useRef(new Set<string>());
  const uploadGeneration = React.useRef(0);
  const postingRef = React.useRef(false);
  const openRef = React.useRef(open);
  function discardUploadedPhotos() {
    uploadedPaths.current.forEach(removeComposePhotoObject);
    uploadedPaths.current.clear();
  }
  function releasePhotoPreviews() {
    photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    photosRef.current = [];
  }
  React.useEffect(() => () => {
    uploadGeneration.current++;
    openRef.current = false;
    if (!postingRef.current) discardUploadedPhotos();
    releasePhotoPreviews();
  }, []);

  // The sheet is reset when it opens, never while it is open: a failed insert must leave
  // everything the poster typed exactly where it is.
  React.useEffect(() => {
    openRef.current = open;
    uploadGeneration.current++;
    if (!postingRef.current) discardUploadedPhotos();
    if (!open) return;
    formSession.current = crypto.randomUUID();
    ratedLogged.current = !!initialProduct;
    logFormStep(formSession.current, "open");
    // "Review this" opens with its product already there to rate: that is reaching the rating step.
    if (initialProduct) logFormStep(formSession.current, "rate");
    releasePhotoPreviews();
    setStage("look-tea");
    setText("");
    setHashtags(initialHashtag ? [initialHashtag] : []);
    setLinkInput("");
    setLinkOwner(null);
    setIsTip(false);
    setClientWork(false);
    setConnection(initialConnection?.connection ?? null);
    setLookIntent(initialConnection?.intent ?? "tried");
    setTriedResult(null);
    setLookPerson("");
    setLookOccasion("");
    setCredits({ makeup: "", hair: "", styling: "" });
    setCreditsOpen(false);
    setSkinSaving(false);
    setSkinError(null);
    setPhotos([]);
    setUploading(false);
    setUploadError(null);
    setLookTitle("");
    setLookItems(initialProduct ? [{
      id: crypto.randomUUID(), slot: slotForProduct(initialProduct.category, initialProduct.subcategory), product: initialProduct,
      freeName: null, shade: initialProduct.shadeName ?? "", verdict: null, howLong: null, isPr: false, pinX: null, pinY: null, pinPhoto: 0,
      similarTo: null, routineAm: false, routinePm: false, insteadOf: null,
    }] : []);
    setRoutineOrder(null);
    setSelectedLookItemId(null);
    setActiveLookPhoto(0);
    setSubmitting(false);
    setSubmitError(null);
  }, [open]);

  async function uploadPhotos(files: File[]) {
    // Up to 4 photos (2026-12-13).
    const room = Math.max(0, 4 - photosRef.current.length);
    const selected = files.slice(0, room);
    if (!selected.length || uploading || postingRef.current) return;
    setUploading(true);
    setUploadError(null);
    setSubmitError(null);
    const generation = uploadGeneration.current;
    try {
      for (const file of selected) {
        const blob = await composePhotoJpeg(file);
        if (generation !== uploadGeneration.current || !openRef.current) return;
        if (blob.size > 8 * 1024 * 1024) throw new Error("Converted photo too large");
        const path = `${viewer.userId}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from("post-photos").upload(path, blob, {
          contentType: "image/jpeg",
        });
        if (error) throw error;
        if (generation !== uploadGeneration.current || !openRef.current) {
          removeComposePhotoObject(path);
          return;
        }
        uploadedPaths.current.add(path);
        const publicUrl = supabase.storage.from("post-photos").getPublicUrl(path).data.publicUrl;
        const photo = { id: path, previewUrl: URL.createObjectURL(blob), publicUrl, blob };
        photosRef.current = [...photosRef.current, photo];
        setPhotos(photosRef.current);
      }
    } catch (error) {
      if (generation === uploadGeneration.current && openRef.current) {
        setUploadError(error instanceof Error && error.message === "Couldn't read that photo. Try a JPG or PNG."
          ? error.message : "Couldn't upload that photo. Try another.");
      }
    } finally {
      if (generation === uploadGeneration.current) setUploading(false);
    }
  }

  function removePhoto(id: string) {
    if (postingRef.current) return;
    const removed = photosRef.current.find((photo) => photo.id === id);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    if (uploadedPaths.current.delete(id)) removeComposePhotoObject(id);
    const removedIndex = photosRef.current.findIndex((photo) => photo.id === id);
    photosRef.current = photosRef.current.filter((photo) => photo.id !== id);
    setPhotos(photosRef.current);
    if (removedIndex >= 0) {
      // Pins on the removed photo are cleared; pins on later photos stay on their own photo.
      setLookItems((prev) => pinsAfterPhotoRemoved(prev, removedIndex));
      setActiveLookPhoto((current) => Math.max(0, Math.min(current > removedIndex ? current - 1 : current, photosRef.current.length - 1)));
    }
    setUploadError(null);
  }

  // Step 1 of "Add products": a tap checks a product into the look, a second tap takes it out again. Two sizes of
  // one shade count as the same product, so a shade is never in a look twice.
  const toggleLookPick = (pick: LookCandidate) => {
    setLookItems((prev) => {
      if (prev.some((item) => lookPickKey(item) === pick.key)) return prev.filter((item) => lookPickKey(item) !== pick.key);
      return [...prev, { id: crypto.randomUUID(), slot: pick.slot, product: pick.product, freeName: pick.freeName, shade: pick.shade, verdict: null, howLong: null, isPr: pick.isPr, pinX: null, pinY: null, pinPhoto: 0, similarTo: null, routineAm: false, routinePm: false }];
    });
  };

  /** The makeup step the Add products list opens at when the form's "Forgot anything?" box is tapped. */
  const [lookAddStart, setLookAddStart] = React.useState<LookSlotKey | null>(null);

  const backToLookForm = () => {
    returnToProducts.current = true;
    setSelectedLookItemId(null);
    setStage("look-tea");
  };

  React.useEffect(() => {
    if (stage !== "look-tea" || !returnToProducts.current) return;
    returnToProducts.current = false;
    document.getElementById("look-products")?.scrollIntoView({ block: "start" });
  }, [stage]);

  const updateLookItem = (id: string, patch: Partial<LookItem>) => {
    setLookItems((prev) => prev.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const removeLookItem = (id: string) => {
    setLookItems((prev) => prev.filter((item) => item.id !== id));
    setSelectedLookItemId((current) => current === id ? null : current);
  };

  const placeLookPin = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!selectedLookItemId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pinX = Math.round(Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) * 1000) / 1000;
    const pinY = Math.round(Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) * 1000) / 1000;
    updateLookItem(selectedLookItemId, { pinX, pinY, pinPhoto: Math.min(activeLookPhoto, Math.max(0, photos.length - 1)) });
  };

  /**
   * The post and its item rows are one user-visible write: if item insertion fails,
   * the just-created owned post is deleted and every compose field stays untouched.
   */
  async function submit() {
    // An earlier photo that could not be read never blocks a post that has a good photo.
    if (submitting || uploading || lookMissing) return;
    const body = text.trim();
    setSubmitting(true);
    setSubmitError(null);
    postingRef.current = true;
    // Rollback removes storage objects, but retains the picked JPEGs for a retry.
    const postPhotos: ComposePhoto[] = [];
    try {
      for (const photo of photos.slice(0, 4)) {
        if (uploadedPaths.current.has(photo.id)) {
          postPhotos.push(photo);
          continue;
        }
        const path = `${viewer.userId}/${crypto.randomUUID()}.jpg`;
        const { error: photoError } = await supabase.storage.from("post-photos").upload(path, photo.blob, { contentType: "image/jpeg" });
        if (photoError) throw photoError;
        uploadedPaths.current.add(path);
        postPhotos.push({ ...photo, id: path, publicUrl: supabase.storage.from("post-photos").getPublicUrl(path).data.publicUrl });
      }
      photosRef.current = postPhotos;
      setPhotos(postPhotos);
    } catch {
      postingRef.current = false;
      if (!openRef.current) discardUploadedPhotos();
      setSubmitting(false);
      setUploadError("Couldn't upload that photo. Try another.");
      return;
    }

    // Stage 3b: the page this post joins. Someone else's link joins the page for that link (made if missing);
    // an own post joins the page or tip the poster linked, and a new look page is made by name here.
    let pageId: string | null = null;
    let triedPostId: string | null = null;
    // A short TikTok link is stored as the video's own link, so a short and a full link of one video share a page.
    let linkUrl: string | null = link.status === "ok" ? link.url : null;
    if (link.status === "ok" && link.platform === "tiktok" && !linkMediaRef(link.url, "tiktok")) {
      try { linkUrl = resolvedUrl(await resolveLink({ data: { url: link.url } })) ?? link.url; } catch { linkUrl = link.url; }
    }
    let attachSourceTo: string | null = null;
    let attachPerson: { id: string; occasion: string | null } | null = null;
    try {
      const findOrCreatePerson = async (typed: string): Promise<{ id: string; name: string } | null> => {
        const clean = typed.replace(/\s+/g, " ").trim();
        if (!canCreatePersonName(clean)) return null;
        const key = personNameKey(clean);
        const known = people.find((person) => person.name_key === key);
        if (known) return known;
        const lookup = async () => {
          const found = await (supabase as any).from("people").select("id, name").eq("name_key", key).maybeSingle();
          if (found.error) throw found.error;
          return found.data as { id: string; name: string } | null;
        };
        const existing = await lookup();
        if (existing) return existing;
        const base = personSlug(clean) ?? `person-${crypto.randomUUID().slice(0, 8)}`;
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const slug = attempt === 0 ? base : `${base}-${crypto.randomUUID().slice(0, 4)}`;
          const made = await (supabase as any).from("people").insert({ name: clean, slug, created_by: viewer.userId }).select("id, name").single();
          if (!made.error && made.data) return made.data as { id: string; name: string };
          // Someone added the same person a moment ago: use theirs. Otherwise the address was taken: try another.
          const again = await lookup();
          if (again) return again;
          if (made.error?.code !== "23505") throw made.error;
        }
        throw new Error("the person could not be added");
      };
      const findOrCreate = async (kind: "look" | "tip", name: string, sourceUrl: string | null, personId: string | null = null, occasion: string | null = null): Promise<string> => {
        const lookup = () => {
          let q = (supabase as any).from("post_pages").select("id").eq("kind", kind);
          if (sourceUrl) { const m = sourceUrlMatch(sourceUrl); q = m.op === "like" ? q.like("source_url", m.value) : q.eq("source_url", m.value); }
          else q = q.is("source_url", null).eq("name_key", pageNameKey(name));
          return q.limit(1).maybeSingle();
        };
        const found = await lookup();
        if (found.error) throw found.error;
        if (found.data?.id) return found.data.id as string;
        const made = await (supabase as any).from("post_pages")
          .insert({
            kind, name: cutWhole(cleanPageName(name), 120), source_url: sourceUrl, created_by: viewer.userId,
            ...(kind === "look" ? { person_id: personId, occasion: personId && occasion?.trim() ? cutWhole(occasion.replace(/\s+/g, " ").trim(), 80) : null } : {}),
          })
          .select("id").single();
        if (!made.error && made.data?.id) return made.data.id as string;
        // Someone made the same page a moment ago: use theirs.
        const again = await lookup();
        if (again.data?.id) return again.data.id as string;
        throw made.error ?? new Error("the page could not be created");
      };
      if (postLinkOwner === "other" && link.status === "ok") {
        const autoKind = autoPageKindForQuote({
          linkOwner: postLinkOwner,
          departments: orderedLookItems.map((item) => productDepartment({ category: item.product?.category ?? null, subcategory: item.product?.subcategory ?? null, slot: item.slot, typed: !item.product })),
        });
        if (autoKind === "look") {
          const person = await findOrCreatePerson(lookPerson);
          // A page name holds 120 characters; a long person plus occasion is cut there, never dropped.
          const name = cutWhole(cleanPageName(lookPageTitle(person?.name, lookOccasion, lookTitle)), 120);
          if (canCreatePageName(name)) {
            // A page made earlier by name with the same name takes this link (2026-12-12 design: the official list
            // joins the same page). Only when no page has this link yet.
            const match = sourceUrlMatch(linkUrl!);
            const byLinkQuery = (supabase as any).from("post_pages").select("id").eq("kind", "look");
            const byLink = await (match.op === "like" ? byLinkQuery.like("source_url", match.value) : byLinkQuery.eq("source_url", match.value)).limit(1).maybeSingle();
            if (byLink.error) throw byLink.error;
            if (byLink.data?.id) pageId = byLink.data.id as string;
            else {
              const byName = await (supabase as any).from("post_pages").select("id").eq("kind", "look").is("source_url", null).eq("name_key", pageNameKey(name)).maybeSingle();
              if (byName.error) throw byName.error;
              if (byName.data?.id) {
                pageId = byName.data.id as string;
                attachSourceTo = pageId;
                // The page also takes whose look and when / where, if it has no person yet (stage 9, #28).
                attachPerson = person ? { id: person.id, occasion: lookOccasion.trim() || null } : null;
              }
              else pageId = await findOrCreate("look", name, linkUrl!, person?.id ?? null, lookOccasion);
            }
          }
        } else {
          const name = cleanPageName(lookTitle);
          if (autoKind && canCreatePageName(name)) pageId = await findOrCreate(autoKind, name, linkUrl!);
        }
      } else if (activeConnection?.type === "page") {
        pageId = activeConnection.pageId;
      } else if (activeConnection?.type === "tip-post") {
        triedPostId = activeConnection.postId;
      } else if (activeConnection?.type === "new-look") {
        // "Sabrina Carpenter Coachella 2024" with Sabrina Carpenter already on Skintea: the page gets her and the rest
        // as the occasion. No match: the page keeps the typed name only.
        const split = splitPersonFromName(activeConnection.name, people);
        pageId = await findOrCreate("look", split ? lookPageTitle(split.person.name, split.occasion, activeConnection.name) : activeConnection.name, null, split?.person.id ?? null, split?.occasion ?? null);
      }
    } catch (pageError) {
      postingRef.current = false;
      if (!openRef.current) discardUploadedPhotos();
      setSubmitting(false);
      setSubmitError(`Couldn't post: ${pageError instanceof Error ? pageError.message : "the page could not be linked"}`);
      return;
    }

    const { data: insertedPost, error } = await (supabase as any).from("product_posts").insert({
      product_id: null,
      user_id: viewer.userId,
      username: viewer.username,
      avatar_url: viewer.avatarUrl,
      // Client work (A1) is on a client's face, not the artist's: no skin type, so it never enters the skin-type
      // numbers (Chi, 2026-12-20). The product page shows it as a makeup artist's review instead.
      skin_type: postKind === "A1" ? null : viewer.skinType,
      headline: promptContext ? promptContext.trim() : null,
      title: lookTitle.trim(),
      body,
      // Every post from the shared form is stored as 'look-tea'. This is an internal value only and is never
      // shown; what kind of post it is lives in `kind` (classifyPost).
      post_type: "look-tea",
      hashtags,
      steps: [],
      photo_urls: postPhotos.map((photo) => photo.publicUrl),
      quoted_post_id: quotedPostId ?? null,
      link_url: linkUrl,
      link_platform: link.status === "ok" ? link.platform : null,
      link_owner: postLinkOwner,
      is_tip: tipOn,
      kind: postKind,
      page_id: pageId,
      tried_post_id: triedPostId,
      tried_result: connectedTip ? triedResult : null,
      credits: postLinkOwner === "other" ? cleanCredits(credits) : null,
    }).select("id").single();

    if (error || !insertedPost?.id) {
      postingRef.current = false;
      if (!openRef.current) discardUploadedPhotos();
      setSubmitting(false);
      setSubmitError(isInviteOnlyError(error) ? INVITE_ONLY_MESSAGE : `Couldn't post: ${error?.message ?? "the post could not be created"}`);
      return;
    }

    const items = orderedLookItems.map((item, index) => ({
      post_id: insertedPost.id,
      position: index + 1,
      slot: item.slot,
      product_id: item.product?.id ?? null,
      free_name: item.product ? null : item.freeName,
      shade: item.shade.trim() || null,
      // Null only on someone else's link, where a rating is optional; the database refuses it anywhere else.
      verdict: item.verdict,
      how_long: item.howLong,
      is_pr: item.isPr,
      pin_x: item.pinX,
      pin_y: item.pinY,
      pin_photo: item.pinX !== null && item.pinY !== null ? item.pinPhoto : 0,
      // Stage 3a. Positions are this list's order (1-based); the database refuses an item pointing at itself.
      ...(() => {
        const similarTo = similarClean[index]?.similarTo ?? null;
        const target = similarTo ? orderedLookItems.findIndex((other) => other.id === similarTo) : -1;
        const step = routineOrder ? routineOrder.indexOf(item.id) : -1;
        return {
          similar_to_position: target >= 0 ? target + 1 : null,
          routine_order: step >= 0 ? step + 1 : null,
          routine_am: step >= 0 && !!item.routineAm,
          routine_pm: step >= 0 && !!item.routinePm,
          // Stage 3c: only a recreation (B3) keeps "Instead of"; never the item's own product.
          instead_of_product_id: postKind === "B3" && item.insteadOf && item.insteadOf.id !== item.product?.id ? item.insteadOf.id : null,
        };
      })(),
    }));

    if (items.length) {
      const { error: itemsError } = await (supabase as any).from("product_post_items").insert(items);
      if (itemsError) {
        await (supabase as any).from("product_posts").delete().eq("id", insertedPost.id).eq("user_id", viewer.userId);
        discardUploadedPhotos();
        postingRef.current = false;
        setSubmitting(false);
        setSubmitError(`Couldn't post: ${itemsError.message}`);
        return;
      }
    }

    logFormStep(formSession.current, "posted");
    // Stage 9: the name-made page this link joined takes it as its original (only while it has none).
    if (attachSourceTo) {
      const attached = await (supabase as any).rpc("attach_page_source", {
        p_page_id: attachSourceTo, p_post_id: insertedPost.id, p_person_id: attachPerson?.id ?? null, p_occasion: attachPerson?.occasion ?? null,
      });
      if (attached.error || attached.data !== true) {
        console.error("attach page source failed", attached.error);
        toast("Posted. The look page couldn't take this link, so it stays on your post.");
      }
    }

    postPhotos.forEach((photo) => uploadedPaths.current.delete(photo.id));
    postingRef.current = false;
    if (!openRef.current) discardUploadedPhotos();
    setSubmitting(false);
    // Rated products go on the poster's own shelf (2026-12-13). The post is already saved: a shelf failure never
    // undoes or blocks it, and the toast shows only the count of rows that were really inserted. A product left
    // unrated on someone else's link is not added: the poster has not said they used it.
    const shelfSources = ratedShelfSources(orderedLookItems.map((item) => ({
      productId: item.product?.id ?? null,
      freeName: item.product ? null : item.freeName,
      shade: item.shade.trim() || null,
      verdict: item.verdict,
      isPr: item.isPr,
    })));
    if (shelfSources.length) {
      const postId = insertedPost.id as string;
      const userId = viewer.userId;
      void addLookItemsToShelf({
        userId,
        postId,
        // A post without a name is not tied to the poster's public profile, so its shelf rows stay private.
        isPublic: !!viewer.username,
        items: shelfSources,
      }).then((ids) => {
        if (!ids.length) return;
        toast(`${ids.length} ${ids.length === 1 ? "item" : "items"} added to your Shelf`, {
          duration: 8000,
          action: {
            label: "Undo",
            onClick: () => {
              void undoShelfAdds(userId, postId, ids).then((ok) => {
                if (!ok) toast("Couldn't undo. Remove the items from My Shelf.");
              });
            },
          },
        });
      }).catch((shelfError) => console.error("shelf add failed", shelfError));
    }
    // Feed taste: trying someone's tip counts once the post is saved (2026-12-26).
    if (triedPostId) logPostAction(viewer?.userId, triedPostId, "tried");
    onPosted();
    // The post is saved. Its link's cover, author and title are read on the server afterwards; a failure there
    // changes nothing the poster sees, and the daily check retries it.
    if (link.status === "ok") {
      void fetchLinkDetails({ data: { postId: insertedPost.id as string } }).then(() => onLinkDetails(), () => {});
    }
  }

  const BackBtn = ({ to }: { to: ComposeStage }) => (
    <button
      type="button"
      onClick={() => setStage(to)}
      aria-label="Back"
      style={{ background: "none", border: "none", cursor: "pointer", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center" }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ESPRESSO} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="15 18 9 12 15 6" />
      </svg>
    </button>
  );

  const SheetHead = ({ title, backTo }: { title: string; backTo?: ComposeStage }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", borderBottom: CARD_BORDER, flexShrink: 0 }}>
      {backTo && <BackBtn to={backTo} />}
      <span style={{ fontSize: 16, fontWeight: 500, color: ESPRESSO, flex: 1, fontFamily: SANS }}>{title}</span>
      {!backTo && (
        <button type="button" onClick={() => onOpenChange(false)} aria-label="Close" style={{ background: "none", border: "none", cursor: "pointer", minWidth: 44, minHeight: 44 }}>
          <X size={18} color={ESPRESSO} />
        </button>
      )}
    </div>
  );

  const link = React.useMemo(() => parsePostLink(linkInput), [linkInput]);
  // The owner answer only counts while there is a supported link.
  const postLinkOwner: LinkOwner | null = link.status === "ok" ? linkOwner : null;

  // Someone pastes a link that already has a page: say so, with the page (2026-12-12 design). Posting still works.
  const [existingPage, setExistingPage] = React.useState<{ id: string; kind: "look" | "tip"; name: string; posts: number } | null>(null);
  const pastedUrl = link.status === "ok" && postLinkOwner === "other" ? link.url : null;
  React.useEffect(() => {
    let alive = true;
    setExistingPage(null);
    if (!pastedUrl) return;
    void (async () => {
      // A short TikTok link is resolved first, so it finds the page its full link made (2026-12-20).
      let url = pastedUrl;
      if (/^https:\/\/(vm|vt)\.tiktok\.com\//.test(url) || /^https:\/\/(www\.)?tiktok\.com\/t\//.test(url)) {
        try { url = resolvedUrl(await resolveLink({ data: { url } })) ?? url; } catch { /* keep the pasted link */ }
        if (!alive) return;
      }
      const match = sourceUrlMatch(url);
      const pages = (supabase as any).from("post_pages").select("id, kind, name");
      const { data, error } = await (match.op === "like" ? pages.like("source_url", match.value) : pages.eq("source_url", match.value)).limit(1).maybeSingle();
      if (!alive || error || !data) return;
      const { count } = await supabase.from("product_posts").select("id", { count: "exact", head: true }).eq("page_id", data.id).is("hidden_at", null);
      if (alive) setExistingPage({ id: data.id, kind: data.kind === "tip" ? "tip" : "look", name: data.name, posts: count ?? 0 });
    })();
    return () => { alive = false; };
  }, [pastedUrl]);
  const linkIssue = linkProblem(link, linkOwner);
  // Stage 9: people already on Skintea, for "Whose look?" suggestions and for matching a look made by name.
  React.useEffect(() => {
    let alive = true;
    void readAllPages<any>((from, to) => (supabase as any).from("people").select("id, name, name_key, post_pages(id)").order("name").order("id").range(from, to)).then((res) => {
      if (alive && !res.error) setPeople(res.rows.map((row) => ({ id: row.id, name: row.name, name_key: row.name_key, looks: (row.post_pages ?? []).length })));
    });
    return () => { alive = false; };
  }, []);
  // Someone else's look (makeup products) that has no page yet: ask whose look and when / where, and offer credits.
  const askLookDetails = postLinkOwner === "other" && link.status === "ok" && !existingPage && autoPageKindForQuote({
    linkOwner: postLinkOwner,
    departments: orderedLookItems.map((item) => productDepartment({ category: item.product?.category ?? null, subcategory: item.product?.subcategory ?? null, slot: item.slot, typed: !item.product })),
  }) === "look";
  // Someone else's link, or a guess (A2): products are optional and so is each product's rating. Only what the poster
  // has used gets rated; an unrated product never becomes a review or a My Shelf row (2026-12-18).
  // Same test classifyPost uses for A2: an own post connected to a look (existing or new) with the guess intent.
  // Client work (A1) wins over a guess (classifyPost runs A1 first), and A1 needs every rating, so it is not a guess.
  const tipConnected = !!connection && connection.type !== "new-look" && connectionIsTip(connection);
  const clientWorkFirst = !!viewer?.isMakeupPro && clientWork && postLinkOwner !== "other" && !tipConnected && orderedLookItems.some((item) =>
    productDepartment({ category: item.product?.category ?? null, subcategory: item.product?.subcategory ?? null, slot: item.slot, typed: !item.product }) === "Makeup");
  const guessing = postLinkOwner !== "other" && !!connection && lookIntent === "guess"
    && !(connection.type !== "new-look" && connectionIsTip(connection)) && !clientWorkFirst;
  const ratingsOptional = postLinkOwner === "other" || guessing;
  const tipOffered = showTipChip({ linkOwner: postLinkOwner, productCount: lookItems.length, title: lookTitle, caption: text });
  const tipOn = tipOffered && isTip;
  // Only a makeup professional sees it, only on their own post with makeup in it; nobody else gets an extra choice.
  const clientWorkOffered = !!viewer?.isMakeupPro && postLinkOwner !== "other" && !tipConnected && orderedLookItems.some((item) =>
    productDepartment({ category: item.product?.category ?? null, subcategory: item.product?.subcategory ?? null, slot: item.slot, typed: !item.product }) === "Makeup");
  const clientWorkOn = clientWorkOffered && clientWork;
  // Someone else's link joins its page automatically, so a manual connection only counts on an own post.
  const activeConnection = postLinkOwner === "other" ? null : connection;
  const connectedTip = !!activeConnection && activeConnection.type !== "new-look" && connectionIsTip(activeConnection);
  // The caption example changes with the way in (2026-12-13 design).
  const captionPlaceholder = initialProduct ? "How did it work on your skin?"
    : clientWorkOn ? "Who was it for, and what was the brief?"
    : activeConnection && connectedTip ? "Did it work for you?"
    : activeConnection && lookIntent === "guess" ? "Which products do you think were used?"
    : activeConnection ? "How close did you get? What did you swap?"
    : "Write a caption…";
  // Stage 3c: on a recreation of an existing look page, the products of its breakdowns are the "Instead of" choices.
  // "Instead of" belongs to a recreation (B3) only, never to client work (A1).
  const recreatingPageId = activeConnection?.type === "page" && activeConnection.kind === "look" && lookIntent === "tried" && !clientWorkOn ? activeConnection.pageId : null;
  const [insteadChoices, setInsteadChoices] = React.useState<InsteadOfOption[]>([]);
  React.useEffect(() => {
    let alive = true;
    if (!recreatingPageId) { setInsteadChoices([]); return; }
    void (async () => {
      const { data } = await (supabase as any).from("product_post_items")
        .select("product_id, products!product_id(id, name, brand, price), product_posts!inner(page_id, kind)")
        .eq("product_posts.page_id", recreatingPageId).in("product_posts.kind", ["quote", "A1"]).not("product_id", "is", null).limit(500);
      if (!alive) return;
      const rows = ((data ?? []) as { products: { id: string; name: string | null; brand: string | null; price: number | null } | { id: string; name: string | null; brand: string | null; price: number | null }[] | null }[])
        .map((row) => (Array.isArray(row.products) ? row.products[0] : row.products) ?? null)
        .filter((product): product is { id: string; name: string | null; brand: string | null; price: number | null } => !!product);
      setInsteadChoices(insteadOfOptions(rows));
    })();
    return () => { alive = false; };
  }, [recreatingPageId]);
  const postKind = classifyPost({
    linkOwner: postLinkOwner,
    products: orderedLookItems.map((item) => ({
      category: item.product?.category ?? null,
      subcategory: item.product?.subcategory ?? null,
      slot: item.slot,
      typed: !item.product,
      verdict: item.verdict,
    })),
    title: lookTitle,
    caption: text,
    isTip: tipOn,
    clientWork: clientWorkOn,
    fromReview: !!initialProduct,
    hasSimilar: similarClean.some((item) => item.similarTo !== null),
    hasRoutine: routineOrder !== null,
    connection: !activeConnection ? null : connectedTip ? { kind: "tip" } : { kind: "look", intent: lookIntent },
  });
  // What still stops the post, named for the poster; null when it can post.
  const lookMissing = lookMissingRequirement({
    photoCount: photos[0]?.publicUrl ? photos.length : 0,
    uploading,
    title: lookTitle,
    items: orderedLookItems.map((item) => ({ name: draftItemName(item), verdict: item.verdict })),
    linkProblem: linkIssue,
    ratingsOptional,
  }) ?? (connectedTip && !triedResult ? "Pick how the tip worked" : null);
  const lookTeaReady = !lookMissing && !submitting;

  // Asked once, only when the profile has no skin type: the tap saves it to the profile and the line goes away.
  async function saveSkinType(skinType: string) {
    if (skinSaving) return;
    setSkinSaving(true);
    setSkinError(null);
    const update = await supabase.from("profiles").update({ skin_type: skinType }, { count: "exact" }).eq("user_id", viewer.userId);
    let failed = !!update.error;
    if (!failed && update.count === 0) failed = !!(await supabase.from("profiles").insert({ user_id: viewer.userId, skin_type: skinType })).error;
    setSkinSaving(false);
    if (failed) { setSkinError("Couldn't save your skin type. Try again."); return; }
    onSkinTypeSaved(skinType);
  }

  const submitBar = (label: string, ready: boolean, onClick: () => void, missing: string | null = null) => (
    <div style={{ padding: "10px 16px 16px", borderTop: CARD_BORDER, background: WARM_WHITE }}>
      {submitError && <div style={{ fontSize: 13, color: CRIMSON, marginBottom: 8 }}>{submitError}</div>}
      {missing && !submitting && <div role="status" style={{ fontSize: 13, fontWeight: 500, color: ESPRESSO, marginBottom: 8 }}>To post: {missing}</div>}
      <button
        type="button"
        disabled={!ready}
        onClick={onClick}
        style={{
          width: "100%", background: ready ? CRIMSON : NEUTRAL_FILL, color: ready ? WARM_WHITE : DISABLED,
          border: "none", borderRadius: 999, minHeight: 48, fontSize: 14, fontWeight: 500,
          cursor: ready ? "pointer" : "not-allowed", fontFamily: SANS,
        }}
      >
        {submitting ? "Posting…" : label}
      </button>
      <div style={{ fontSize: 13, color: CAPTION, lineHeight: 1.5, marginTop: 10 }}>
        Your post is public on Skintea{viewer.username ? ` as ${viewer.username}` : " without a name"}.
      </div>
    </div>
  );

  const selectedLookItem = orderedLookItems.find((item) => item.id === selectedLookItemId) ?? null;
  const LookTeaStage = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <SheetHead title="Spill the tea" />
      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        {!viewer.username && <UsernamePrompt warnDraft />}
        {!viewer.skinType && (
          <div role="group" aria-label="Your skin type" style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>Your skin type (saved to your profile)</div>
            <div style={{ display: "flex", gap: 4 }}>
              {SKIN_TYPES.map((skinType) => (
                <button
                  key={skinType}
                  type="button"
                  disabled={skinSaving}
                  onClick={() => void saveSkinType(skinType)}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "0 2px", borderRadius: 999, border: CARD_BORDER, background: "#fff", color: ESPRESSO, fontSize: 12, fontFamily: SANS, cursor: skinSaving ? "wait" : "pointer", textTransform: "capitalize" }}
                >
                  {skinType === "combination" ? "Combo" : skinType}
                </button>
              ))}
            </div>
            {skinError && <div role="alert" style={{ marginTop: 6, fontSize: 13, color: CRIMSON }}>{skinError}</div>}
          </div>
        )}
        {quotePreview}
        {promptContext && (
          <div style={{ background: WARM_WHITE, border: CARD_BORDER, borderRadius: 10, padding: "10px 12px", marginBottom: 14 }}>
            <div style={{ ...FIELD_LABEL, marginBottom: 3 }}>Replying to</div>
            <div style={{ fontSize: 13, color: ESPRESSO }}>{promptContext}</div>
          </div>
        )}
        <PhotoUploadField
          label="Photos (optional, up to 4, the first is the cover)"
          showRequirement={false}
          photos={photos}
          max={4}
          uploading={uploading}
          error={uploadError}
          onFiles={(files) => void uploadPhotos(files)}
          onRemove={removePhoto}
          renderMain={(firstPhoto) => {
            const photoIndex = Math.min(activeLookPhoto, photos.length - 1);
            const photo = photos[photoIndex] ?? firstPhoto;
            return (
            <div style={{ marginTop: 10 }}>
              {photos.length > 1 && (
                <div role="group" aria-label="Photos in this look" style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  {photos.map((thumb, index) => (
                    <button
                      key={thumb.id}
                      type="button"
                      onClick={() => setActiveLookPhoto(index)}
                      aria-label={`Show photo ${index + 1} of ${photos.length}`}
                      aria-pressed={index === photoIndex}
                      style={{ width: 56, height: 56, padding: 0, overflow: "hidden", borderRadius: 8, border: index === photoIndex ? `2px solid ${ESPRESSO}` : CARD_BORDER, background: NEUTRAL_FILL, cursor: "pointer" }}
                    >
                      <img src={thumb.previewUrl} alt="" style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
                    </button>
                  ))}
                </div>
              )}
              <div style={{ position: "relative", overflow: "hidden", borderRadius: 12, border: CARD_BORDER, background: NEUTRAL_FILL }}>
                <img src={photo.previewUrl} alt={`Selected Look Tea photo ${photoIndex + 1}`} style={{ display: "block", width: "100%", aspectRatio: "4 / 5", objectFit: "cover" }} />
                <button
                  type="button"
                  onClick={placeLookPin}
                  disabled={!selectedLookItem}
                  aria-label={selectedLookItem ? "Place the selected product's number on the photo" : "Select a product before placing a number"}
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", padding: 0, background: "transparent", border: "none", cursor: selectedLookItem ? "crosshair" : "default", touchAction: "manipulation" }}
                >
                  {orderedLookItems.map((item, index) => item.pinX !== null && item.pinY !== null && item.pinPhoto === photoIndex && (
                    <span
                      key={item.id}
                      style={{ position: "absolute", left: `${item.pinX * 100}%`, top: `${item.pinY * 100}%`, transform: "translate(-50%, -50%)", width: 30, height: 30, borderRadius: "50%", background: ESPRESSO, color: WARM_WHITE, border: `2px solid ${WARM_WHITE}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 500, pointerEvents: "none" }}
                    >
                      {index + 1}
                    </span>
                  ))}
                </button>
                <button
                  type="button"
                  onClick={() => removePhoto(photo.id)}
                  aria-label={`Remove photo ${photoIndex + 1}`}
                  style={{ position: "absolute", zIndex: 2, top: 4, right: 4, minWidth: 44, minHeight: 44, border: "none", borderRadius: "50%", background: WARM_WHITE, color: ESPRESSO, cursor: "pointer" }}
                >
                  <X size={16} style={{ margin: "auto" }} />
                </button>
              </div>
              {/* Pins are optional and never stop a post. */}
              {selectedLookItem && (
                <p style={{ margin: "8px 0 0", fontSize: 13, color: CAPTION, lineHeight: 1.5 }}>
                  Optional: tap the photo to pin the number for {draftItemName(selectedLookItem)}.
                </p>
              )}
            </div>
            );
          }}
        />

        <div style={{ marginBottom: 14 }}>
          <label htmlFor="post-link" style={{ ...FIELD_LABEL, display: "block" }}>Link (optional)</label>
          <input
            id="post-link"
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={linkInput}
            maxLength={2000}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="Instagram, TikTok, YouTube, X or Threads link"
            aria-invalid={link.status === "unsupported"}
            aria-describedby={link.status === "unsupported" ? "post-link-problem" : undefined}
            style={LOOK_INPUT}
          />
          {link.status === "unsupported" && (
            <div id="post-link-problem" role="alert" style={{ marginTop: 6, fontSize: 13, color: CRIMSON }}>{LINK_UNSUPPORTED}</div>
          )}
          {link.status === "ok" && (
            <>
              <div role="group" aria-label={`Whose ${PLATFORM_LABEL[link.platform]} post is this?`} style={{ display: "flex", gap: 8, marginTop: 8 }}>
                {([["mine", "This is mine"], ["other", "Someone else's"]] as const).map(([value, label]) => {
                  const on = linkOwner === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setLinkOwner(value)}
                      style={{ flex: 1, minHeight: 44, borderRadius: 999, border: `1px solid ${on ? ESPRESSO : BORDER}`, background: on ? ESPRESSO : "#fff", color: on ? WARM_WHITE : ESPRESSO, fontSize: 14, fontWeight: 500, fontFamily: SANS, cursor: "pointer" }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {linkIssue === LINK_OTHER_X_THREADS && (
                <div role="alert" style={{ marginTop: 6, fontSize: 13, color: CRIMSON }}>{LINK_OTHER_X_THREADS}</div>
              )}
              {postLinkOwner === "other" && existingPage && (
                <a href={`/${existingPage.kind === "tip" ? "tips" : "looks"}/${existingPage.id}`} target="_blank" rel="noopener"
                  style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 44, marginTop: 6, fontSize: 13, lineHeight: 1.4, color: CAPTION, textDecoration: "none" }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{existingPageLine(existingPage.name, existingPage.kind, existingPage.posts)}</span>
                  <span style={{ flexShrink: 0, color: ESPRESSO, fontWeight: 500 }}>See it ›</span>
                </a>
              )}
            </>
          )}
        </div>

        <label htmlFor="look-title" style={{ display: "block", fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 6 }}>Title</label>
        <input
          id="look-title"
          value={lookTitle}
          maxLength={80}
          onChange={(e) => setLookTitle(e.target.value)}
          placeholder="Dolphin makeup for date night"
          style={{ ...LOOK_INPUT, marginBottom: 12 }}
        />

        {askLookDetails && (
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="look-person" style={{ display: "block", fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 6 }}>Whose look?</label>
            <input id="look-person" list="look-person-list" value={lookPerson} maxLength={80} onChange={(e) => setLookPerson(e.target.value)}
              placeholder="Sabrina Carpenter" autoComplete="off" style={{ ...LOOK_INPUT, marginBottom: 10 }} />
            <datalist id="look-person-list">
              {/* Only people who already have a look: a name left by a post that failed never shows up. */}
              {people.filter((person) => person.looks > 0).slice(0, 500).map((person) => <option key={person.id} value={person.name} />)}
            </datalist>
            {/* When / where belongs to a person's look, so it opens once a name is typed (never dropped silently). */}
            {lookPerson.trim() && (
              <>
                <label htmlFor="look-occasion" style={{ display: "block", fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 6 }}>When / where</label>
                <input id="look-occasion" value={lookOccasion} maxLength={80} onChange={(e) => setLookOccasion(e.target.value)}
                  placeholder="Coachella 2024" style={{ ...LOOK_INPUT, marginBottom: 6 }} />
                <div style={{ fontSize: 13, color: CAPTION, marginBottom: 8, overflowWrap: "anywhere" }}>Page: {lookPageTitle(lookPerson, lookOccasion, lookTitle)}</div>
              </>
            )}
            {!creditsOpen ? (
              <button type="button" onClick={() => setCreditsOpen(true)}
                style={{ minHeight: 44, padding: 0, border: "none", background: "transparent", color: CRIMSON, fontSize: 13, fontFamily: SANS, cursor: "pointer" }}>
                + Add credits from the caption
              </button>
            ) : (
              <div role="group" aria-label="Credits" style={{ marginTop: 4 }}>
                {CREDIT_ROLES.map((role) => (
                  <input key={role.key} aria-label={role.label} value={credits[role.key]} maxLength={80}
                    onChange={(e) => setCredits((now) => ({ ...now, [role.key]: e.target.value }))}
                    placeholder={`${role.label} @name`} style={{ ...LOOK_INPUT, marginBottom: 8 }} />
                ))}
              </div>
            )}
          </div>
        )}

        <textarea
          value={text}
          maxLength={2200}
          onChange={(e) => setText(e.target.value)}
          placeholder={captionPlaceholder}
          aria-label="Caption"
          style={{ ...LOOK_INPUT, minHeight: 104, resize: "vertical", lineHeight: 1.5, marginBottom: tipOffered ? 8 : 18 }}
        />
        {tipOffered && (
          <button
            type="button"
            aria-pressed={isTip}
            onClick={() => setIsTip((on) => !on)}
            style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 14px", marginBottom: 18, borderRadius: 999, border: `1px ${isTip ? "solid" : "dashed"} ${isTip ? ESPRESSO : BORDER}`, background: isTip ? ESPRESSO : "#fff", color: isTip ? WARM_WHITE : ESPRESSO, fontSize: 13, fontWeight: 500, fontFamily: SANS, cursor: "pointer" }}
          >
            This is a tip
          </button>
        )}
        {clientWorkOffered && (
          <button
            type="button"
            aria-pressed={clientWork}
            onClick={() => setClientWork((on) => !on)}
            style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 14px", marginBottom: 18, marginLeft: tipOffered ? 8 : 0, borderRadius: 999, border: `1px ${clientWork ? "solid" : "dashed"} ${clientWork ? ESPRESSO : BORDER}`, background: clientWork ? ESPRESSO : "#fff", color: clientWork ? WARM_WHITE : ESPRESSO, fontSize: 13, fontWeight: 500, fontFamily: SANS, cursor: "pointer" }}
          >
            This is my work on a client
          </button>
        )}
        {postLinkOwner !== "other" && (
          <PostConnectPicker
            connection={connection}
            onConnection={setConnection}
            intent={lookIntent}
            onIntent={setLookIntent}
            hideIntent={clientWorkOn}
            result={triedResult}
            onResult={setTriedResult}
          />
        )}

        <LookPickedList
          items={orderedLookItems}
          selectedId={selectedLookItemId}
          onSelect={setSelectedLookItemId}
          onChange={updateLookItem}
          onRemove={removeLookItem}
          onAdd={(slot) => { setLookAddStart(slot ?? null); setStage("look-add"); }}
          hasPhotos={photos.length > 0}
          ratingsOptional={ratingsOptional}
        />

        <LookHashtagField hashtags={hashtags} setHashtags={setHashtags} />
      </div>
      {submitBar("Post", lookTeaReady, () => void submit(), lookMissing)}
    </div>
  );

  const AddStage = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", borderBottom: CARD_BORDER, flexShrink: 0 }}>
        <button type="button" onClick={backToLookForm} aria-label="Back to your post" style={{ background: "none", border: "none", cursor: "pointer", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ESPRESSO} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <span style={{ fontSize: 16, fontWeight: 500, color: ESPRESSO, flex: 1, fontFamily: SANS }}>Add products</span>
      </div>
      <LookAddProducts
        userId={viewer.userId}
        items={lookItems}
        onToggle={toggleLookPick}
        onRemove={removeLookItem}
        onNext={() => { setLookAddStart(null); setStage("look-rate"); }}
        startSlot={lookAddStart}
      />
    </div>
  );

  const RateStage = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <SheetHead title="How was each one?" backTo="look-add" />
      <LookRateProducts
        items={orderedLookItems}
        onChange={updateLookItem}
        onRemove={removeLookItem}
        onBack={() => setStage("look-add")}
        onDone={backToLookForm}
        ratingsOptional={ratingsOptional}
        routineOrder={routineOrder}
        routineEligibleIds={routineEligibleIds}
        onRoutineOrderChange={setRoutineOrder}
        insteadOfOptions={insteadChoices}
      />
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className={`mx-auto max-w-[480px] overflow-hidden border-0 p-0 [&>button.absolute]:hidden ${stage === "look-add" || stage === "look-rate" ? "h-dvh" : "h-[90vh] rounded-t-3xl"}`}
        style={{ background: WARM_WHITE }}
      >
        {/* Read by screen readers only; the visible headings are inside each step. */}
        <SheetTitle className="sr-only">{stage === "look-tea" ? "New post" : stage === "look-add" ? "Add products" : "How was each one?"}</SheetTitle>
        <SheetDescription className="sr-only">Share a post on Skintea.</SheetDescription>
        {stage === "look-tea" && LookTeaStage}
        {stage === "look-add" && AddStage}
        {stage === "look-rate" && RateStage}
      </SheetContent>
    </Sheet>
  );
}

// resolvePostLink answers { url }. A refused sign-in comes back as a 401 Response, whose own .url is the server's
// address, so only a plain { url: string } answer counts; anything else keeps the link as pasted.
function resolvedUrl(result: unknown): string | null {
  if (!result || typeof result !== "object" || (typeof Response !== "undefined" && result instanceof Response)) return null;
  const url = (result as { url?: unknown }).url;
  return typeof url === "string" && url ? url : null;
}
