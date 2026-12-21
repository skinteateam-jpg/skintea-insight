import LookTextTile from "@/components/LookTextTile";
import { tileLabel } from "@/lib/teaGrid";
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Flame, Link2, MessageCircle, Share2, Tag } from "lucide-react";
import {
  ESPRESSO,
  CRIMSON,
  WARM_WHITE,
  CARD_WHITE,
  BORDER,
  CAPTION,
  NEUTRAL_FILL,
  CARD_BORDER,
  SANS,
  DISPLAY,
  SKIN_CHARACTER,
  SKIN_PLAIN,
  normalizeSkin,
  shortAgo,
} from "@/components/TalkPostCard";
import { captionFirstLine, groupItemsBySlot, orderBySlot } from "@/lib/lookSlots";
import { reboughtPositions } from "@/lib/shelfFromPost";
import { productBoxSections } from "@/lib/postRoutine";
import { connectionThumbnail, creatorName, triedTipLabel, type ConnectionLine } from "@/lib/postPages";
import { inheritedTrend } from "@/lib/trends";
import { loadTrendData } from "@/lib/useTrendData";
import { gridPicture } from "@/components/PostGrid";
import { cheaperLabel } from "@/lib/postInsteadOf";
import { coverUrl, postMediaLayout } from "@/lib/postMedia";
import { LookLinkVideo, LookQuoteBox, LookSourceLink } from "@/components/LookLinkMedia";
import { supabase } from "@/integrations/supabase/client";

export const LOOK_ITEM_COLS =
  "position, slot, product_id, free_name, shade, verdict, how_long, is_pr, pin_x, pin_y, pin_photo, routine_order, routine_am, routine_pm, similar_to_position, instead_of_product_id, products!product_id(id, name, brand, image_url, shade_name, category, subcategory, product_url, price)";

export type LookTeaVariant = "feed" | "full";

import type { LookTeaVerdict, LookHowLong } from "@/lib/lookVerdicts";
export type { LookTeaVerdict } from "@/lib/lookVerdicts";

export type LookTeaPost = {
  id: string;
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  skin_type: string | null;
  title: string | null;
  body: string | null;
  loved: string | null;
  watch_out: string | null;
  photo_urls: string[] | null;
  tag: string | null;
  hashtags: string[] | null;
  created_at: string;
  /** The one optional link on the post (cleaned) and its platform; both null when there is none. */
  link_url?: string | null;
  link_platform?: string | null;
  /** 'mine' or 'other' (someone else's link, shown as a quote). */
  link_owner?: string | null;
  /** Written by the server only: what was read about the original, its stored cover and whether it is still up. */
  link_author?: string | null;
  link_title?: string | null;
  link_cover_path?: string | null;
  link_status?: string | null;
  /** Stage 3b: the connection line (⑤) to a look page, a tip page or a tip post; worked out by postPages.ts. */
  connection?: ConnectionLine | null;
  /** The post's kind (postKind.ts); a guess (A2) titles its products "Guessed". */
  kind?: string | null;
};

export type LookTeaProduct = {
  id: string;
  name: string | null;
  brand: string | null;
  image_url: string | null;
  shade_name: string | null;
  product_url: string | null;
  price: number | null;
  category: string | null;
  subcategory: string | null;
};

export type LookTeaItem = {
  position: number;
  product_id: string | null;
  free_name: string | null;
  shade: string | null;
  /** null only for a product left unrated on someone else's link. */
  verdict: LookTeaVerdict | null;
  how_long: LookHowLong | null;
  is_pr: boolean;
  pin_x: number | null;
  pin_y: number | null;
  /** Which photo (0-based) the number pin sits on. */
  pin_photo: number;
  /** The slot the poster put it in (lookSlots.ts); null on items posted before slots existed. */
  slot: string | null;
  /** Stage 3a: place in the post's "In this order" routine (1-based) and its AM / PM; null outside a routine. */
  routine_order: number | null;
  routine_am: boolean;
  routine_pm: boolean;
  /** Stage 3a: the position of the item this one is "Similar to", or null. */
  similar_to_position: number | null;
  /** Stage 3c: on a recreation (B3), the catalog product of the original look this one replaces. */
  instead_of_product_id: string | null;
  products: LookTeaProduct | null;
};

/** The shape returned by LOOK_ITEM_COLS. Some client versions wrap joined rows in an array. */
export type LookTeaItemRow = Omit<LookTeaItem, "products" | "routine_order" | "routine_am" | "routine_pm" | "similar_to_position" | "instead_of_product_id"> & {
  instead_of_product_id?: string | null;
  routine_order?: number | null;
  routine_am?: boolean | null;
  routine_pm?: boolean | null;
  similar_to_position?: number | null;
  products: LookTeaProduct | LookTeaProduct[] | null;
};

export function mapLookTeaItem(row: LookTeaItemRow): LookTeaItem {
  return {
    position: row.position,
    product_id: row.product_id,
    free_name: row.free_name,
    shade: row.shade,
    verdict: row.verdict,
    how_long: row.how_long ?? null,
    is_pr: row.is_pr,
    pin_x: row.pin_x,
    pin_y: row.pin_y,
    pin_photo: row.pin_photo ?? 0,
    slot: row.slot ?? null,
    routine_order: row.routine_order ?? null,
    routine_am: !!row.routine_am,
    routine_pm: !!row.routine_pm,
    similar_to_position: row.similar_to_position ?? null,
    instead_of_product_id: row.instead_of_product_id ?? null,
    products: Array.isArray(row.products) ? (row.products[0] ?? null) : row.products,
  };
}

export type LookTeaCardProps = {
  post: LookTeaPost;
  items: LookTeaItem[];
  variant: LookTeaVariant;
  authorHref?: string | null;
  saved: boolean;
  onSave: () => void;
  onOpen?: () => void;
  viewerId?: string | null;
  voteBlock?: React.ReactNode;
  /** Fire, comments and share. When given, Save moves from the header to the right of this row. */
  social?: LookTeaSocial;
  footer?: React.ReactNode;
};

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function verdictColor(verdict: LookTeaVerdict | null): string {
  if (verdict === "Wouldn't repurchase") return CRIMSON;
  if (verdict === "Repurchased") return ESPRESSO;
  return CAPTION;
}

function stop(event: React.MouseEvent) {
  event.stopPropagation();
}


function SaveIconButton({ saved, onSave }: { saved: boolean; onSave: () => void }) {
  const label = saved ? "Unsave look" : "Save look";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onSave();
      }}
      style={{
        width: 44,
        height: 44,
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        border: "none",
        background: "transparent",
        color: saved ? CRIMSON : ESPRESSO,
        cursor: "pointer",
      }}
    >
      <Bookmark size={20} fill={saved ? CRIMSON : "none"} aria-hidden="true" />
    </button>
  );
}

/** Fire, comments and share for a Look Tea, with Save on the right. A count is null until it has loaded. */
export type LookTeaSocial = {
  fireCount: number | null;
  fired: boolean;
  onFire: () => void;
  commentCount: number | null;
  onComments: () => void;
  onShare: () => void;
};

const SOCIAL_BUTTON: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  padding: "0 8px",
  border: "none",
  background: "transparent",
  color: ESPRESSO,
  fontFamily: SANS,
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};

function SocialRow({ social, saved, onSave }: { social: LookTeaSocial; saved: boolean; onSave: () => void }) {
  const fireLabel = social.fired ? "Remove fire" : "Fire";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 2, padding: "2px 6px 0" }}>
      <button
        type="button"
        aria-label={social.fireCount === null ? fireLabel : `${fireLabel}, ${social.fireCount}`}
        aria-pressed={social.fired}
        title={fireLabel}
        onClick={(event) => { event.stopPropagation(); social.onFire(); }}
        style={{ ...SOCIAL_BUTTON, color: social.fired ? CRIMSON : ESPRESSO }}
      >
        <Flame size={20} fill={social.fired ? CRIMSON : "none"} aria-hidden="true" />
        {social.fireCount !== null && <span>{social.fireCount}</span>}
      </button>
      <button
        type="button"
        aria-label={social.commentCount === null ? "Comments" : `Comments, ${social.commentCount}`}
        title="Comments"
        onClick={(event) => { event.stopPropagation(); social.onComments(); }}
        style={SOCIAL_BUTTON}
      >
        <MessageCircle size={20} aria-hidden="true" />
        {social.commentCount !== null && <span>{social.commentCount}</span>}
      </button>
      <button
        type="button"
        aria-label="Share"
        title="Share"
        onClick={(event) => { event.stopPropagation(); social.onShare(); }}
        style={SOCIAL_BUTTON}
      >
        <Share2 size={20} aria-hidden="true" />
      </button>
      <span style={{ flex: 1 }} />
      <SaveIconButton saved={saved} onSave={onSave} />
    </div>
  );
}

const CAROUSEL_ARROW: React.CSSProperties = {
  position: "absolute",
  top: "50%",
  width: 44,
  height: 44,
  transform: "translateY(-50%)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  background: "transparent",
  padding: 0,
  cursor: "pointer",
};

const CAROUSEL_ARROW_DISC: React.CSSProperties = {
  width: 30,
  height: 30,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: `1px solid ${BORDER}`,
  borderRadius: "50%",
  background: CARD_WHITE,
  color: ESPRESSO,
};

/** The look's photos, one per swipe, with dots. Pins are drawn on the photo they belong to. */
function PhotoCarousel({
  photos, alt, renderPins, onPhotoClick, lastSlide = null,
}: {
  photos: string[];
  alt: string;
  /** The post's linked video, shown after the photos at the same size. */
  lastSlide?: React.ReactNode;
  renderPins?: ((photoIndex: number) => React.ReactNode) | undefined;
  /** Tap on a photo (the detail page shows or hides its product numbers). */
  onPhotoClick?: ((photoIndex: number) => void) | undefined;
}) {
  const scroller = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(0);
  const total = photos.length + (lastSlide ? 1 : 0);
  const many = total > 1;
  const go = (index: number) => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  };
  return (
    <div>
      <div style={{ position: "relative" }}>
        <div
          ref={scroller}
          className="no-scrollbar"
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth) setActive(Math.min(total - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
          }}
          style={{ display: "flex", overflowX: many ? "auto" : "hidden", scrollSnapType: "x mandatory", scrollbarWidth: "none" }}
        >
          {photos.map((url, index) => (
            <div
              key={`${url}-${index}`}
              onClick={onPhotoClick ? (event) => { event.stopPropagation(); onPhotoClick(index); } : undefined}
              style={{ position: "relative", flex: "0 0 100%", aspectRatio: "4 / 5", scrollSnapAlign: "start", background: NEUTRAL_FILL }}
            >
              <img
                src={url}
                alt={many ? `${alt}, photo ${index + 1} of ${photos.length}` : alt}
                loading={index === 0 ? undefined : "lazy"}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
              {renderPins?.(index)}
            </div>
          ))}
          {lastSlide && (
            <div style={{ position: "relative", flex: "0 0 100%", aspectRatio: "4 / 5", scrollSnapAlign: "start", background: NEUTRAL_FILL }}>
              {lastSlide}
            </div>
          )}
        </div>
        {many && active > 0 && (
          <button
            type="button"
            aria-label="Previous photo"
            onClick={(event) => { event.stopPropagation(); go(active - 1); }}
            style={{ ...CAROUSEL_ARROW, left: 4 }}
          >
            <span style={CAROUSEL_ARROW_DISC}><ChevronLeft size={18} aria-hidden="true" /></span>
          </button>
        )}
        {many && active < total - 1 && (
          <button
            type="button"
            aria-label="Next photo"
            onClick={(event) => { event.stopPropagation(); go(active + 1); }}
            style={{ ...CAROUSEL_ARROW, right: 4 }}
          >
            <span style={CAROUSEL_ARROW_DISC}><ChevronRight size={18} aria-hidden="true" /></span>
          </button>
        )}
      </div>
      {many && (
        <div
          role="img"
          aria-label={`Slide ${active + 1} of ${total}`}
          style={{ display: "flex", justifyContent: "center", gap: 6, paddingTop: 10 }}
        >
          {Array.from({ length: total }, (_unused, index) => (
            <span
              key={index}
              style={{ width: 6, height: 6, borderRadius: "50%", background: index === active ? ESPRESSO : BORDER }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProductImage({ item, size = 44 }: { item: LookTeaItem; size?: number }) {
  const imageUrl = clean(item.products?.image_url);
  return (
    <span
      style={{
        position: "relative",
        display: "block",
        width: size,
        height: size,
        flexShrink: 0,
        overflow: "hidden",
        borderRadius: 8,
        border: CARD_BORDER,
        background: NEUTRAL_FILL,
      }}
    >
      {imageUrl && (
        <img
          src={imageUrl}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      )}
      {item.is_pr && (
        <span
          style={{
            position: "absolute",
            top: 2,
            right: 2,
            border: CARD_BORDER,
            borderRadius: 4,
            background: CARD_WHITE,
            color: ESPRESSO,
            padding: "1px 3px",
            fontSize: 11,
            lineHeight: 1.2,
            fontWeight: 600,
          }}
        >
          PR
        </span>
      )}
    </span>
  );
}

function FeedProductStrip({ items }: { items: LookTeaItem[] }) {
  if (items.length === 0) return null;
  return (
    <div
      className="no-scrollbar"
      style={{ display: "flex", gap: 10, overflowX: "auto", scrollbarWidth: "none" }}
    >
      {items.map((item) => {
        const productId = clean(item.product_id);
        const caption = (
          <span
            style={{
              display: "block",
              width: 72,
              marginTop: 5,
              color: verdictColor(item.verdict),
              fontSize: 11,
              lineHeight: 1.25,
              textAlign: "center",
            }}
          >
            {[item.verdict, item.how_long].filter(Boolean).join(" · ")}
          </span>
        );
        const content = (
          <>
            <ProductImage item={item} />
            {caption}
          </>
        );
        return productId ? (
          <Link
            key={item.position}
            to="/product-detail/$id"
            params={{ id: productId }}
            onClick={stop}
            aria-label={clean(item.products?.name) ?? "View product"}
            style={{
              minWidth: 44,
              minHeight: 44,
              flexShrink: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textDecoration: "none",
            }}
          >
            {content}
          </Link>
        ) : (
          <div
            key={item.position}
            style={{
              minWidth: 44,
              minHeight: 44,
              flexShrink: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}

/** ⑤ The connection line: grey, one line, opens the Skintea page it names. */
/** The small picture on the connection line (2026-12-12 design): the linked page's top post with a picture (the
 *  original first, then most fires), never this post; a tried tip shows the tip's own picture. None = name only. */
function useConnectionThumb(line: ConnectionLine, postId: string): string | null {
  const [thumb, setThumb] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    setThumb(null);
    void (async () => {
      const cols = "id, kind, photo_urls, link_cover_path, link_status, created_at";
      const query = line.to === "post"
        ? supabase.from("product_posts").select(cols).eq("id", line.id).limit(1)
        : supabase.from("product_posts").select(cols).eq("page_id", line.id).is("hidden_at", null).order("created_at", { ascending: false }).limit(40);
      const { data, error } = await (query as any);
      if (!alive || error) return;
      const rows = (data ?? []) as { id: string; kind: string | null; photo_urls: string[] | null; link_cover_path: string | null; link_status: string | null; created_at: string }[];
      if (!rows.length) return;
      const counts = line.to === "post" ? null : await supabase.rpc("look_post_counts", { p_post_ids: rows.map((row) => row.id) });
      if (!alive) return;
      const fires = new Map<string, number>(((counts && !counts.error ? counts.data : []) ?? []).map((row: { post_id: string; fire_count: number }) => [row.post_id, row.fire_count] as [string, number]));
      setThumb(connectionThumbnail(rows.map((row) => ({
        id: row.id, kind: row.kind, fires: fires.get(row.id) ?? 0, createdAt: row.created_at,
        picture: gridPicture({ id: row.id, kind: row.kind, title: null, photoUrls: row.photo_urls, linkCoverPath: row.link_cover_path, linkStatus: row.link_status }),
      })), line.to === "post" ? null : postId));
    })();
    return () => { alive = false; };
  }, [line.to, line.id, postId]);
  return thumb;
}

type TrendLine = { id: string; name: string; slug: string; thumb: string | null };

/** Stage 7: the post's trend line (⑤, second line): its own trend from its hashtags, or for a recreation (B3) the
 *  trend its look page carries most. Thumbnail = the trend's No.1 post by fires with a picture, never this post. */
function useTrendLine(postId: string, kind: string | null | undefined, line: ConnectionLine | null | undefined): TrendLine | null {
  const [trend, setTrend] = React.useState<TrendLine | null>(null);
  const lookPageId = line?.to === "look" ? line.id : null;
  React.useEffect(() => {
    let alive = true;
    setTrend(null);
    void (async () => {
      const db = supabase as any;
      const own = await db.from("product_post_trends").select("trend_id").eq("post_id", postId);
      if (!alive || own.error) return;
      // A post in two trends shows the bigger one (most posts), then the name, so the choice is stable.
      const ownIds = ((own.data ?? []) as { trend_id: string }[]).map((row) => row.trend_id);
      let trendId: string | null = ownIds[0] ?? null;
      if (ownIds.length > 1) {
        const data = await loadTrendData();
        if (!alive) return;
        const ranked = data.trends.filter((trend) => ownIds.includes(trend.id)).sort((a, b) => b.postCount - a.postCount || a.name.localeCompare(b.name));
        trendId = ranked[0]?.id ?? trendId;
      }
      if (!trendId && kind === "B3" && lookPageId) {
        const pagePosts = await db.from("product_posts").select("id").eq("page_id", lookPageId).neq("id", postId).is("hidden_at", null).limit(100);
        const ids = ((pagePosts.data ?? []) as { id: string }[]).map((row) => row.id);
        if (!alive || !ids.length) return;
        const pageTrends = await db.from("product_post_trends").select("trend_id").in("post_id", ids);
        if (!alive || pageTrends.error) return;
        trendId = inheritedTrend(((pageTrends.data ?? []) as { trend_id: string }[]).map((row) => row.trend_id));
      }
      if (!trendId) return;
      const [info, members] = await Promise.all([
        db.from("trends").select("id, name, slug").eq("id", trendId).maybeSingle(),
        db.from("product_post_trends").select("product_posts!inner(id, kind, photo_urls, link_cover_path, link_status, created_at, hidden_at)").is("product_posts.hidden_at", null).eq("trend_id", trendId).limit(100),
      ]);
      if (!alive || info.error || !info.data) return;
      const rows = ((members.data ?? []) as any[]).map((row) => Array.isArray(row.product_posts) ? row.product_posts[0] : row.product_posts).filter(Boolean);
      const counts = rows.length ? await supabase.rpc("look_post_counts", { p_post_ids: rows.map((row: any) => row.id) }) : null;
      if (!alive) return;
      const fires = new Map<string, number>(((counts && !counts.error ? counts.data : []) ?? []).map((row: { post_id: string; fire_count: number }) => [row.post_id, row.fire_count] as [string, number]));
      const ranked = [...rows].sort((a: any, b: any) => (fires.get(b.id) ?? 0) - (fires.get(a.id) ?? 0) || String(b.created_at).localeCompare(String(a.created_at)));
      const top = ranked.find((row: any) => row.id !== postId && gridPicture({ id: row.id, kind: row.kind, title: null, photoUrls: row.photo_urls, linkCoverPath: row.link_cover_path, linkStatus: row.link_status }));
      setTrend({
        id: info.data.id, name: info.data.name, slug: info.data.slug,
        thumb: top ? gridPicture({ id: top.id, kind: top.kind, title: null, photoUrls: top.photo_urls, linkCoverPath: top.link_cover_path, linkStatus: top.link_status }) : null,
      });
    })();
    return () => { alive = false; };
  }, [postId, kind, lookPageId]);
  return trend;
}

function TrendRow({ trend }: { trend: TrendLine }) {
  return (
    <Link to="/trends/$slug" params={{ slug: trend.slug }} onClick={stop}
      style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, color: CAPTION, fontSize: 13, textDecoration: "none", overflow: "hidden" }}>
      {trend.thumb
        ? <img src={trend.thumb} alt="" style={{ width: 28, height: 28, borderRadius: 4, objectFit: "cover", flexShrink: 0, background: "#F5F0EA" }} />
        : <Link2 size={14} aria-hidden="true" style={{ flexShrink: 0 }} />}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{trend.name}</span>
      <ChevronRight size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
    </Link>
  );
}

/** Who made a tip page's tip: the original link's author (someone else's tip shared), else the first own tip's poster. */
function useTipCreator(line: ConnectionLine): string | null {
  const [creator, setCreator] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    setCreator(null);
    if (line.to !== "tip" || line.triedResult === undefined) return;
    void supabase.from("product_posts").select("kind, username, link_owner, link_author").eq("page_id", line.id).is("hidden_at", null)
      .neq("kind", "C5T").order("created_at", { ascending: true }).limit(1)
      .then(({ data, error }: { data: any; error: unknown }) => {
        if (!alive || error || !data?.[0]) return;
        const first = data[0];
        setCreator(first.link_owner === "other" ? first.link_author ?? null : first.username ? `@${first.username}` : null);
      });
    return () => { alive = false; };
  }, [line.to, line.id, line.triedResult]);
  return creator;
}

function ConnectionRow({ line: given, postId }: { line: ConnectionLine; postId: string }) {
  const creator = useTipCreator(given);
  const byCreator = given.triedResult !== undefined ? triedTipLabel(creator, given.triedResult) : null;
  const line = byCreator ? { ...given, label: byCreator } : given;
  const thumb = useConnectionThumb(line, postId);
  const style: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, minHeight: 44, marginTop: 6, color: CAPTION, fontSize: 13, textDecoration: "none", overflow: "hidden" };
  const content = <>{thumb
    ? <img src={thumb} alt="" style={{ width: 28, height: 28, borderRadius: 4, objectFit: "cover", flexShrink: 0, background: "#F5F0EA" }} />
    : <Link2 size={14} aria-hidden="true" style={{ flexShrink: 0 }} />}<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{line.label}</span><ChevronRight size={14} aria-hidden="true" style={{ flexShrink: 0 }} /></>;
  if (line.to === "post") return <Link to="/tea-products/$postId" params={{ postId: line.id }} onClick={stop} style={style}>{content}</Link>;
  if (line.to === "tip") return <Link to="/tips/$pageId" params={{ pageId: line.id }} onClick={stop} style={style}>{content}</Link>;
  return <Link to="/looks/$pageId" params={{ pageId: line.id }} onClick={stop} style={style}>{content}</Link>;
}

const PR_CHIP: React.CSSProperties = {
  border: CARD_BORDER, borderRadius: 4, color: ESPRESSO, padding: "1px 4px", fontSize: 11, lineHeight: 1.3, fontWeight: 600,
};

/** Compact product rows inside the post card; catalog rows link to their exact shade. */
function ProductsDropdown({
  open,
  onToggle,
  items,
  highlighted,
  rebought,
  heading = null,
  insteadOf,
}: {
  /** Stage 3c: the replaced original products by id (name and price), loaded by the card. */
  insteadOf?: ReadonlyMap<string, { name: string | null; price: number | null }>;
  /** "In this video" on someone else's link; null keeps the product count alone. */
  heading?: string | null;
  open: boolean;
  onToggle: () => void;
  items: LookTeaItem[];
  /** The item (by position) a tapped photo pin points at. */
  highlighted: number | null;
  /** Positions of PR items the author later bought themselves. */
  rebought: ReadonlySet<number>;
}) {
  const listId = React.useId();
  // Stage 3a: a routine comes first (numbered, AM / PM), then the slot groups; a Similar item follows its original.
  const groups = React.useMemo(() => productBoxSections(items, groupItemsBySlot), [items]);
  const countLabel = `${items.length} ${items.length === 1 ? "product" : "products"}`;

  return (
    <div style={{ marginTop: 12, borderTop: CARD_BORDER }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${heading ? `${heading}: ` : ""}${countLabel}, ${open ? "hide" : "show"} the list`}
        onClick={(event) => { event.stopPropagation(); onToggle(); }}
        style={{ width: "100%", minHeight: 56, display: "flex", alignItems: "center", gap: 10, padding: "8px 0", border: "none", background: "transparent", cursor: "pointer", fontFamily: SANS, textAlign: "left" }}
      >
        <span style={{ flexShrink: 0, color: ESPRESSO, fontSize: 14, fontWeight: 600 }}>{heading ? `${heading} · ${countLabel}` : countLabel}</span>
        {open
          ? <ChevronUp size={18} color={ESPRESSO} style={{ flexShrink: 0 }} aria-hidden="true" />
          : <ChevronDown size={18} color={ESPRESSO} style={{ flexShrink: 0 }} aria-hidden="true" />}
        <span style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "flex-end", gap: 6, overflow: "hidden" }}>
          {items.slice(0, 5).map((item) => <ProductImage key={item.position} item={item} size={36} />)}
        </span>
      </button>
      {/* Height animates through the grid row, so the comments below only slide down and up. */}
      <div
        id={listId}
        className="grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        {/* Hidden once closed (after the slide finishes), so the rows cannot be tabbed to or read out. */}
        <div
          inert={!open}
          className="motion-reduce:transition-none"
          style={{ minHeight: 0, overflow: "hidden", visibility: open ? "visible" : "hidden", transition: `visibility 0s linear ${open ? 0 : 300}ms` }}
        >
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label ?? "Products"}>
              {group.label && (
                <h3 style={{ margin: "10px 0 0", paddingLeft: 8, color: CAPTION, fontSize: 13, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                  {group.label}
                </h3>
              )}
              {group.rows.map(({ item, number, similarTo }) => {
                const productId = clean(item.product_id);
                const freeName = clean(item.free_name);
                const name = clean(item.products?.name) ?? freeName;
                const shade = clean(item.shade) ?? clean(item.products?.shade_name);
                const isHighlighted = highlighted === item.position;
                const rowStyle: React.CSSProperties = {
                  display: "flex", alignItems: "center", gap: 10, minHeight: 64,
                  padding: "10px 8px", borderBottom: CARD_BORDER, borderRadius: isHighlighted ? 8 : 0,
                  background: isHighlighted ? NEUTRAL_FILL : "transparent", transition: "background-color 400ms ease",
                  color: ESPRESSO, textDecoration: "none",
                };
                const rowContent = (
                  <>
                    {number !== null && <span aria-label={`Step ${number}`} style={{ width: 22, height: 22, flexShrink: 0, borderRadius: "50%", background: ESPRESSO, color: WARM_WHITE, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{number}</span>}
                    {similarTo && <span aria-hidden="true" style={{ flexShrink: 0, color: CAPTION, fontSize: 14, marginLeft: 6 }}>←</span>}
                    <ProductImage item={item} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {similarTo && <div style={{ color: CAPTION, fontSize: 12 }}>Similar to {clean(similarTo.products?.name) ?? clean(similarTo.free_name)}</div>}
                      {item.instead_of_product_id && insteadOf?.get(item.instead_of_product_id) && (() => {
                        const original = insteadOf.get(item.instead_of_product_id)!;
                        const cheaper = cheaperLabel(item.products?.price ?? null, original.price);
                        return <div style={{ color: CAPTION, fontSize: 12 }}>Instead of {clean(original.name) ?? "the original"}{cheaper ? <span style={{ color: CRIMSON }}>{` · ${cheaper}`}</span> : null}</div>;
                      })()}
                      <div style={{ fontSize: 14, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
                      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, marginTop: 3, color: CAPTION, fontSize: 12 }}>
                        {shade && <><span>{shade}</span>{(item.verdict || item.how_long || item.is_pr) && <span aria-hidden="true">·</span>}</>}
                        {(item.verdict || item.how_long) && <span style={{ border: `1px solid ${verdictColor(item.verdict)}`, borderRadius: 999, padding: "1px 6px", color: verdictColor(item.verdict), fontSize: 11, fontWeight: 500, lineHeight: 1.4 }}>{[item.verdict, item.how_long].filter(Boolean).join(" · ")}</span>}
                        {item.is_pr && <span style={PR_CHIP}>{rebought.has(item.position) ? "PR → Bought it again" : "PR"}</span>}
                      </div>
                    </div>
                    {productId && <ChevronRight size={18} style={{ flexShrink: 0 }} aria-hidden="true" />}
                  </>
                );
                const rowProps = {
                  "data-look-product": item.position,
                  "data-highlighted": isHighlighted ? "true" : undefined,
                  style: rowStyle,
                };
                return productId ? (
                  <Link key={item.position} to="/product-detail/$id" params={{ id: productId }} onClick={stop} {...rowProps}>
                    {rowContent}
                  </Link>
                ) : (
                  <div key={item.position} {...rowProps}>{rowContent}</div>
                );
              })}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LookTeaCard({
  post,
  items,
  variant,
  authorHref = null,
  saved,
  onSave,
  onOpen,
  voteBlock = null,
  social,
  footer = null,
}: LookTeaCardProps) {
  const [productsOpen, setProductsOpen] = React.useState(false);
  // A tapped photo pin opens the product list and points at its row for a moment.
  const [pinTarget, setPinTarget] = React.useState<{ position: number; delay: number } | null>(null);
  const articleRef = React.useRef<HTMLElement | null>(null);
  const [rebought, setRebought] = React.useState<ReadonlySet<number>>(() => new Set());
  // The detail page keeps the photo clean: product numbers appear when the photo is tapped.
  const [pinsShown, setPinsShown] = React.useState(false);
  const orderedItems = React.useMemo(
    () => orderBySlot([...items].sort((a, b) => a.position - b.position)),
    [items],
  );
  const hasPin = (item: LookTeaItem) =>
    item.pin_x !== null && item.pin_y !== null && Number.isFinite(item.pin_x) && Number.isFinite(item.pin_y);
  const anyPins = orderedItems.some(hasPin);

  React.useEffect(() => {
    if (!pinTarget) return;
    // When the list was closed, wait for it to finish opening so the row is at its final place.
    const scroll = window.setTimeout(() => {
      const row = articleRef.current?.querySelector(`[data-look-product="${pinTarget.position}"]`);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      row?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    }, pinTarget.delay);
    const clear = window.setTimeout(() => setPinTarget(null), pinTarget.delay + 2200);
    return () => { window.clearTimeout(scroll); window.clearTimeout(clear); };
  }, [pinTarget]);

  // "PR → Bought it again" comes from the author's public shelf; a look posted without a name has no public shelf rows.
  const authorId = variant === "full" && clean(post.username) ? clean(post.user_id) : null;
  React.useEffect(() => {
    let active = true;
    if (!authorId || !orderedItems.some((item) => item.is_pr)) { setRebought(new Set()); return; }
    void (async () => {
      const { data, error } = await supabase.from("shelf_items")
        .select("product_id, product_name, shade")
        .eq("user_id", authorId).eq("is_public", true).eq("is_pr", true).not("rebought_at", "is", null);
      if (!active) return;
      setRebought(error ? new Set() : reboughtPositions(orderedItems, data ?? []));
    })();
    return () => { active = false; };
  }, [authorId, orderedItems]);
  // Stage 3c: names and prices of the original products this recreation replaces (only on the full card).
  const insteadIds = React.useMemo(() => [...new Set(orderedItems.map((item) => item.instead_of_product_id).filter((id): id is string => !!id))].sort().join(","), [orderedItems]);
  const [insteadOf, setInsteadOf] = React.useState<ReadonlyMap<string, { name: string | null; price: number | null }>>(() => new Map());
  React.useEffect(() => {
    let active = true;
    if (variant !== "full" || !insteadIds) { setInsteadOf(new Map()); return; }
    void (async () => {
      const { data, error } = await supabase.from("products").select("id, name, price").in("id", insteadIds.split(","));
      if (!active || error) return;
      setInsteadOf(new Map(((data ?? []) as { id: string; name: string | null; price: number | null }[]).map((row) => [row.id, { name: row.name, price: row.price }])));
    })();
    return () => { active = false; };
  }, [variant, insteadIds]);
  const full = variant === "full";
  const skin = normalizeSkin(post.skin_type);
  const handle = clean(post.username);
  const href = handle ? clean(authorHref) : null;
  const photos = (post.photo_urls ?? []).map((url) => clean(url)).filter((url): url is string => !!url);
  const title = clean(post.title);
  // A player error, confirmed by the server, switches this card to its removed state without a reload.
  const [removedNow, setRemovedNow] = React.useState(false);
  const markRemoved = React.useCallback(() => setRemovedNow(true), []);
  const linkStatus = removedNow ? "removed" : post.link_status ?? null;
  const layout = React.useMemo(() => postMediaLayout({
    photos,
    link: clean(post.link_url) ? {
      url: post.link_url ?? null,
      platform: post.link_platform ?? null,
      owner: post.link_owner ?? null,
      status: linkStatus,
      coverUrl: coverUrl(import.meta.env.VITE_SUPABASE_URL, post.link_cover_path, linkStatus),
      author: post.link_author ?? null,
      title: post.link_title ?? null,
    } : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [photos.join("|"), post.link_url, post.link_platform, post.link_owner, linkStatus, post.link_cover_path, post.link_author, post.link_title]);
  const hasTile = layout.slides.some((slide) => slide.type === "tile");
  const productsHeading = layout.productsHeading ?? (post.kind === "A2" ? "Guessed" : post.kind === "A1" ? "Used in this look" : null);
  const trendLine = useTrendLine(post.id, post.kind, post.connection);
  // Someone else's tip shared (C5 shared): "Shared by @me" and "from @creator" in the header (design mock).
  const sharedTip = post.kind === "quote" && post.connection?.to === "tip";
  const sharedFrom = creatorName(post.link_author);
  const videoSlide = layout.slides.find((slide) => slide.type === "video");
  const showCarousel = photos.length > 0 || !!videoSlide;
  const loved = clean(post.loved);
  const watchOut = clean(post.watch_out);
  const body = clean(post.body);
  const captionLine = captionFirstLine(post.body);
  const time = full ? shortAgo(post.created_at) : null;
  const plainLine = [skin ? SKIN_PLAIN[skin] : null, time].filter(Boolean).join(" · ");
  // Older looks carry one of the fixed tags as a key ("warned-you"); it reads as its label.
  const rawTag = clean(post.tag);
  const tag = rawTag === "grwm" ? "GRWM" : rawTag ? rawTag.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : null;
  const hashtags = (post.hashtags ?? [])
    .map((value) => clean(value)?.replace(/^#+/, "") ?? null)
    .filter((value): value is string => Boolean(value));

  return (
    <>
      <article
        ref={articleRef}
        role={onOpen ? "button" : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (!onOpen || event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        }}
        style={{
          overflow: "hidden",
          border: CARD_BORDER,
          borderRadius: 12,
          background: CARD_WHITE,
          color: ESPRESSO,
          fontFamily: SANS,
          cursor: onOpen ? "pointer" : "default",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px" }}>
          {handle && (() => {
            const avatar = (
              <span
                style={{
                  width: 40,
                  height: 40,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  overflow: "hidden",
                  border: CARD_BORDER,
                  borderRadius: "50%",
                  background: NEUTRAL_FILL,
                  color: ESPRESSO,
                  fontSize: 15,
                  fontWeight: 500,
                }}
              >
                {clean(post.avatar_url) ? (
                  <img
                    src={post.avatar_url ?? ""}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                ) : (
                  handle.charAt(0).toLowerCase()
                )}
              </span>
            );
            return href ? (
              <a
                href={href}
                aria-label={`@${handle}'s profile`}
                onClick={stop}
                style={{ padding: 2, margin: -2, flexShrink: 0, textDecoration: "none" }}
              >
                {avatar}
              </a>
            ) : avatar;
          })()}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 7 }}>
              {sharedTip && handle && <span style={{ color: CAPTION, fontSize: 13 }}>Shared by</span>}
              {handle && (href ? (
                <a
                  href={href}
                  onClick={stop}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    minHeight: 44,
                    margin: "-12px 0",
                    padding: "12px 0",
                    color: ESPRESSO,
                    fontSize: 14,
                    fontWeight: 500,
                    textDecoration: "none",
                  }}
                >
                  @{handle}
                </a>
              ) : (
                <span style={{ color: ESPRESSO, fontSize: 14, fontWeight: 500 }}>@{handle}</span>
              ))}
              {skin && (
                <span
                  style={{
                    color: ESPRESSO,
                    fontFamily: DISPLAY,
                    fontStyle: "italic",
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  {SKIN_CHARACTER[skin]}
                </span>
              )}
            </div>
            {/* A1: the artist's own work on a client (official side), not the poster's own face. */}
            {post.kind === "A1" && <div style={{ marginTop: 1, color: CRIMSON, fontSize: 12 }}>Makeup artist · their work</div>}
            {sharedTip && sharedFrom && <div style={{ marginTop: 1, color: CRIMSON, fontSize: 12, overflowWrap: "anywhere" }}>from {sharedFrom}</div>}
            {full && plainLine && (
              <div style={{ marginTop: 2, color: CAPTION, fontSize: 13 }}>{plainLine}</div>
            )}
          </div>
          {!social && <SaveIconButton saved={saved} onSave={onSave} />}
        </div>

        {!hasTile && title && <h2 style={{ margin: 0, padding: showCarousel ? "0 14px 12px" : "0 14px 2px", color: ESPRESSO, fontFamily: "Georgia, serif", fontSize: full ? 20 : 18, fontWeight: 500, lineHeight: 1.35, overflowWrap: "anywhere" }}>{title}</h2>}
        {hasTile && <div style={{ aspectRatio: "4 / 5" }}><LookTextTile title={title} fontSize={full ? 24 : 22} heading label={tileLabel(post.kind, false, post.connection?.to === "tip" ? "tip" : post.connection?.to === "look" ? "look" : null)} /></div>}
        {layout.note && <p role="note" style={{ margin: 0, padding: "10px 14px 0", color: CAPTION, fontSize: 13 }}>{layout.note}</p>}
        {showCarousel && (
          <PhotoCarousel
            photos={photos}
            lastSlide={videoSlide?.type === "video" ? <LookLinkVideo video={videoSlide.video} postId={post.id} label={title ?? "post video"} onRemoved={markRemoved} /> : null}
            alt={title ?? "Look Tea post"}
            onPhotoClick={full && anyPins ? () => setPinsShown((shown) => !shown) : undefined}
            renderPins={full && anyPins ? (photoIndex) => {
              const onPhoto = orderedItems.filter((item) => hasPin(item) && item.pin_photo === photoIndex);
              if (onPhoto.length === 0) return null;
              return (
                <>
                  {pinsShown && onPhoto.map((item) => (
                    <button
                      key={item.position}
                      type="button"
                      aria-label={`Product ${item.position}: ${clean(item.products?.name) ?? clean(item.free_name) ?? "open the product list"}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setPinTarget({ position: item.position, delay: productsOpen ? 0 : 340 });
                        setProductsOpen(true);
                      }}
                      style={{
                        // Kept inside the photo and above the carousel arrows, so a pin at the edge can still be tapped.
                        position: "absolute", zIndex: 2,
                        left: `clamp(15px, ${(item.pin_x ?? 0) * 100}%, calc(100% - 15px))`,
                        top: `clamp(15px, ${(item.pin_y ?? 0) * 100}%, calc(100% - 15px))`,
                        width: 44, height: 44, transform: "translate(-50%, -50%)", display: "flex", alignItems: "center",
                        justifyContent: "center", border: "none", background: "transparent", padding: 0, cursor: "pointer",
                      }}
                    >
                      <span
                        style={{
                          width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center",
                          border: `1px solid ${BORDER}`, borderRadius: "50%", background: CARD_WHITE, color: ESPRESSO,
                          fontSize: 13, fontWeight: 600,
                        }}
                      >
                        {item.position}
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={pinsShown}
                    aria-label={pinsShown ? "Hide products on this photo" : "Show products on this photo"}
                    onClick={(event) => { event.stopPropagation(); setPinsShown((shown) => !shown); }}
                    style={{ position: "absolute", left: 4, bottom: 4, width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", padding: 0, cursor: "pointer" }}
                  >
                    <span style={{ width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "50%", background: pinsShown ? CARD_WHITE : ESPRESSO, color: pinsShown ? ESPRESSO : CARD_WHITE, border: `1px solid ${pinsShown ? BORDER : ESPRESSO}` }}>
                      <Tag size={15} aria-hidden="true" />
                    </span>
                  </button>
                </>
              );
            } : undefined}
          />
        )}

        {!layout.quote && layout.source && <LookSourceLink source={layout.source} padding="12px 14px 0" />}

        {social && <SocialRow social={social} saved={saved} onSave={onSave} />}

        <div style={{ padding: full ? "6px 14px 14px" : 14 }}>

          {/* Feed: the caption's first line, two lines at most. */}
          {!full && captionLine && (
            <p className="line-clamp-2" style={{ margin: title ? "4px 0 0" : 0, color: ESPRESSO, fontSize: 13, lineHeight: 1.45, overflowWrap: "anywhere" }}>
              {captionLine}
            </p>
          )}

          {!full && layout.quote && <LookQuoteBox quote={layout.quote} source={layout.source} postId={post.id} onRemoved={markRemoved} />}

          {!full && orderedItems.length > 0 && (
            <div style={{ marginTop: title || captionLine || layout.quote ? 12 : 0 }}>
              {productsHeading && <div style={{ marginBottom: 8, color: ESPRESSO, fontSize: 13, fontWeight: 600 }}>{productsHeading}</div>}
              <FeedProductStrip items={orderedItems} />
            </div>
          )}

          {/* Detail: the caption. Posts written before the single caption box keep their Loved / Watch out lines here. */}
          {full && body && (
            <p style={{ margin: title ? "4px 0 0" : 0, color: ESPRESSO, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
              {body}
            </p>
          )}
          {full && loved && (
            <p style={{ margin: "8px 0 0", color: ESPRESSO, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>
              <span style={{ fontWeight: 600 }}>Loved:&nbsp;</span>
              {loved}
            </p>
          )}
          {full && watchOut && (
            <p style={{ margin: "8px 0 0", color: ESPRESSO, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>
              <span style={{ color: CRIMSON, fontWeight: 600 }}>Watch out:&nbsp;</span>
              {watchOut}
            </p>
          )}

          {full && (tag || hashtags.length > 0) && (
            <p style={{ margin: "8px 0 0", color: CAPTION, fontSize: 13, lineHeight: 1.6, overflowWrap: "anywhere" }}>
              {[...(tag ? [tag] : []), ...hashtags.map((hashtag) => `#${hashtag}`)].join("  ")}
            </p>
          )}

          {post.connection && <ConnectionRow line={post.connection} postId={post.id} />}
          {trendLine && <TrendRow trend={trendLine} />}

          {full && layout.quote && <LookQuoteBox quote={layout.quote} source={layout.source} postId={post.id} onRemoved={markRemoved} />}

          {full && orderedItems.length > 0 && (
            <ProductsDropdown
              heading={productsHeading}
              open={productsOpen}
              onToggle={() => setProductsOpen((shown) => !shown)}
              items={orderedItems}
              highlighted={pinTarget?.position ?? null}
              rebought={rebought}
              insteadOf={insteadOf}
            />
          )}

          {full && voteBlock}

          {full && footer}
        </div>
      </article>

    </>
  );
}
