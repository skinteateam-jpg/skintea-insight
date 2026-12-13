import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ExternalLink, Flame, MessageCircle, Share2, Tag } from "lucide-react";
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
import { captionFirstLine, groupItemsBySlot } from "@/lib/lookSlots";
import { buildShopButtons, fetchShopData, logOutboundClick } from "@/lib/retailerShop";
import type { ShopButton } from "@/lib/retailerShop";
import { reboughtPositions } from "@/lib/shelfFromPost";
import { supabase } from "@/integrations/supabase/client";

export const LOOK_ITEM_COLS =
  "position, slot, product_id, free_name, shade, verdict, is_pr, pin_x, pin_y, pin_photo, products(id, name, brand, image_url, shade_name, product_url, price)";

export type LookTeaVariant = "feed" | "full";

export type LookTeaVerdict =
  | "Repurchased"
  | "Would buy again"
  | "On the fence"
  | "Wouldn't repurchase";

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
};

export type LookTeaProduct = {
  id: string;
  name: string | null;
  brand: string | null;
  image_url: string | null;
  shade_name: string | null;
  product_url: string | null;
  price: number | null;
};

export type LookTeaItem = {
  position: number;
  product_id: string | null;
  free_name: string | null;
  shade: string | null;
  verdict: LookTeaVerdict;
  is_pr: boolean;
  pin_x: number | null;
  pin_y: number | null;
  /** Which photo (0-based) the number pin sits on. */
  pin_photo: number;
  /** The slot the poster put it in (lookSlots.ts); null on items posted before slots existed. */
  slot: string | null;
  products: LookTeaProduct | null;
};

/** The shape returned by LOOK_ITEM_COLS. Some client versions wrap joined rows in an array. */
export type LookTeaItemRow = Omit<LookTeaItem, "products"> & {
  products: LookTeaProduct | LookTeaProduct[] | null;
};

export function mapLookTeaItem(row: LookTeaItemRow): LookTeaItem {
  return {
    position: row.position,
    product_id: row.product_id,
    free_name: row.free_name,
    shade: row.shade,
    verdict: row.verdict,
    is_pr: row.is_pr,
    pin_x: row.pin_x,
    pin_y: row.pin_y,
    pin_photo: row.pin_photo ?? 0,
    slot: row.slot ?? null,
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
  /** The reader, used only for outbound-click attribution; never the post author. */
  viewerId?: string | null;
  voteBlock?: React.ReactNode;
  /** Fire, comments and share. When given, Save moves from the header to the right of this row. */
  social?: LookTeaSocial;
  footer?: React.ReactNode;
};

type ShopState =
  | { status: "loading"; buttons: ShopButton[] }
  | { status: "loaded"; buttons: ShopButton[] }
  | { status: "error"; buttons: ShopButton[] };

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function verdictColor(verdict: LookTeaVerdict): string {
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
  photos, alt, renderPins, onPhotoClick,
}: {
  photos: string[];
  alt: string;
  renderPins?: ((photoIndex: number) => React.ReactNode) | undefined;
  /** Tap on a photo (the detail page shows or hides its product numbers). */
  onPhotoClick?: ((photoIndex: number) => void) | undefined;
}) {
  const scroller = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(0);
  const many = photos.length > 1;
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
            if (el.clientWidth) setActive(Math.min(photos.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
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
        {many && active < photos.length - 1 && (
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
          aria-label={`Photo ${active + 1} of ${photos.length}`}
          style={{ display: "flex", justifyContent: "center", gap: 6, paddingTop: 10 }}
        >
          {photos.map((url, index) => (
            <span
              key={`${url}-${index}`}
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
            {item.verdict}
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

const PR_CHIP: React.CSSProperties = {
  border: CARD_BORDER, borderRadius: 4, color: ESPRESSO, padding: "1px 4px", fontSize: 11, lineHeight: 1.3, fontWeight: 600,
};

/** Every product in the look, listed inside the post card: grouped by slot, with shade, verdict, PR mark and where to buy it. */
function ProductsDropdown({
  open,
  onToggle,
  items,
  viewerId,
  highlighted,
  rebought,
}: {
  open: boolean;
  onToggle: () => void;
  items: LookTeaItem[];
  viewerId: string | null;
  /** The item (by position) a tapped photo pin points at. */
  highlighted: number | null;
  /** Positions of PR items the author later bought themselves. */
  rebought: ReadonlySet<number>;
}) {
  const listId = React.useId();
  // Shop links load the first time the list is opened and stay for later opens.
  const [everOpened, setEverOpened] = React.useState(open);
  React.useEffect(() => { if (open) setEverOpened(true); }, [open]);
  const [shopStates, setShopStates] = React.useState<Record<string, ShopState>>({});
  const productsToLoad = React.useMemo(() => {
    const byId = new Map<string, LookTeaItem>();
    for (const item of items) {
      const productId = clean(item.product_id);
      if (productId && !byId.has(productId)) byId.set(productId, item);
    }
    return [...byId.values()];
  }, [items]);
  const groups = React.useMemo(() => groupItemsBySlot(items), [items]);
  const countLabel = `${items.length} ${items.length === 1 ? "product" : "products"}`;

  React.useEffect(() => {
    if (!everOpened) return;
    let active = true;
    setShopStates(
      Object.fromEntries(
        productsToLoad.map((item) => [item.product_id, { status: "loading", buttons: [] }]),
      ) as Record<string, ShopState>,
    );

    for (const item of productsToLoad) {
      const productId = item.product_id;
      if (!productId) continue;
      void (async () => {
        try {
          const { retailers, links } = await fetchShopData(productId);
          const buttons = buildShopButtons({
            retailers,
            links,
            brand: item.products?.brand ?? null,
            productName: item.products?.name ?? item.free_name ?? null,
            productUrl: item.products?.product_url ?? null,
            productPrice: item.products?.price ?? null,
          });
          if (active) setShopStates((current) => ({ ...current, [productId]: { status: "loaded", buttons } }));
        } catch {
          if (active) setShopStates((current) => ({ ...current, [productId]: { status: "error", buttons: [] } }));
        }
      })();
    }

    return () => {
      active = false;
    };
  }, [everOpened, productsToLoad]);

  return (
    <div style={{ marginTop: 12, borderTop: CARD_BORDER }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${countLabel}, ${open ? "hide" : "show"} the list`}
        onClick={(event) => { event.stopPropagation(); onToggle(); }}
        style={{ width: "100%", minHeight: 56, display: "flex", alignItems: "center", gap: 10, padding: "8px 0", border: "none", background: "transparent", cursor: "pointer", fontFamily: SANS, textAlign: "left" }}
      >
        <span style={{ flexShrink: 0, color: ESPRESSO, fontSize: 14, fontWeight: 600 }}>{countLabel}</span>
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
              {group.items.map((item) => {
                const productId = clean(item.product_id);
                const freeName = clean(item.free_name);
                const name = clean(item.products?.name) ?? freeName;
                const brand = clean(item.products?.brand);
                const shade = clean(item.shade) ?? clean(item.products?.shade_name);
                const meta = [brand, shade].filter((part): part is string => Boolean(part)).join(" · ");
                const state = productId ? shopStates[productId] : undefined;
                const isHighlighted = highlighted === item.position;
                const nameStyle: React.CSSProperties = { color: ESPRESSO, fontSize: 14, fontWeight: 500, textDecoration: "none" };
                return (
                  <div
                    key={item.position}
                    data-look-product={item.position}
                    data-highlighted={isHighlighted ? "true" : undefined}
                    style={{
                      padding: "12px 8px", borderBottom: CARD_BORDER, borderRadius: isHighlighted ? 8 : 0,
                      background: isHighlighted ? NEUTRAL_FILL : "transparent", transition: "background-color 400ms ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ width: 18, flexShrink: 0, color: CAPTION, fontSize: 13, textAlign: "center" }}>{item.position}</span>
                      <ProductImage item={item} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                          {name && (productId ? (
                            <Link to="/product-detail/$id" params={{ id: productId }} style={nameStyle}>{name}</Link>
                          ) : (
                            <span style={nameStyle}>{name}</span>
                          ))}
                          {item.is_pr && <span style={PR_CHIP}>{rebought.has(item.position) ? "PR → Bought it again" : "PR"}</span>}
                        </div>
                        {meta && <div style={{ marginTop: 2, color: CAPTION, fontSize: 13 }}>{meta}</div>}
                        {!productId && freeName && <div style={{ marginTop: 2, color: CAPTION, fontSize: 13 }}>Not on Skintea yet</div>}
                        <span style={{ display: "inline-block", marginTop: 5, border: `1px solid ${verdictColor(item.verdict)}`, borderRadius: 999, padding: "2px 9px", color: verdictColor(item.verdict), fontSize: 12, fontWeight: 500, lineHeight: 1.4 }}>{item.verdict}</span>
                      </div>
                    </div>
                    {productId && (
                      <div style={{ marginTop: 10, paddingLeft: 28 }}>
                        {(!state || state.status === "loading") && (
                          <div style={{ color: CAPTION, fontSize: 13 }}>Loading shops…</div>
                        )}
                        {state?.status === "error" && (
                          <div style={{ color: CRIMSON, fontSize: 13 }}>Couldn't load shops. Try again.</div>
                        )}
                        {state?.status === "loaded" && state.buttons.length === 0 && (
                          <div style={{ color: CAPTION, fontSize: 13 }}>No shop links yet</div>
                        )}
                        {state?.status === "loaded" && state.buttons.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            {state.buttons.map((button) => (
                              <a
                                key={button.retailerId}
                                href={button.url}
                                target="_blank"
                                rel="sponsored noopener noreferrer"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  logOutboundClick({
                                    productId,
                                    retailerId: button.retailerId,
                                    userId: viewerId,
                                    linkType: button.linkType,
                                    sourcePage: "look_tea",
                                  });
                                }}
                                style={{
                                  minHeight: 44, display: "inline-flex", alignItems: "center", gap: 6, border: CARD_BORDER,
                                  borderRadius: 999, background: WARM_WHITE, color: ESPRESSO, padding: "0 14px",
                                  textDecoration: "none", fontSize: 13, fontWeight: 500,
                                }}
                              >
                                {button.linkType === "search" ? `Search ${button.name}` : button.name}
                                <ExternalLink size={14} aria-hidden="true" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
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
  viewerId = null,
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
    () => [...items].sort((a, b) => a.position - b.position),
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
  const full = variant === "full";
  const skin = normalizeSkin(post.skin_type);
  const handle = clean(post.username);
  const href = handle ? clean(authorHref) : null;
  const photos = (post.photo_urls ?? []).map((url) => clean(url)).filter((url): url is string => !!url);
  const title = clean(post.title);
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
            {full && plainLine && (
              <div style={{ marginTop: 2, color: CAPTION, fontSize: 13 }}>{plainLine}</div>
            )}
          </div>
          {!social && <SaveIconButton saved={saved} onSave={onSave} />}
        </div>

        {photos.length > 0 && (
          <PhotoCarousel
            photos={photos}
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

        {social && <SocialRow social={social} saved={saved} onSave={onSave} />}

        <div style={{ padding: full ? "6px 14px 14px" : 14 }}>
          {title && (
            <h2 style={{ margin: 0, color: ESPRESSO, fontSize: full ? 16 : 15, fontWeight: full ? 700 : 500, lineHeight: 1.35 }}>
              {title}
            </h2>
          )}

          {/* Feed: the caption's first line, two lines at most. */}
          {!full && captionLine && (
            <p className="line-clamp-2" style={{ margin: title ? "4px 0 0" : 0, color: ESPRESSO, fontSize: 13, lineHeight: 1.45, overflowWrap: "anywhere" }}>
              {captionLine}
            </p>
          )}

          {!full && orderedItems.length > 0 && (
            <div style={{ marginTop: title || captionLine ? 12 : 0 }}>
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

          {full && orderedItems.length > 0 && (
            <ProductsDropdown
              open={productsOpen}
              onToggle={() => setProductsOpen((shown) => !shown)}
              items={orderedItems}
              viewerId={viewerId}
              highlighted={pinTarget?.position ?? null}
              rebought={rebought}
            />
          )}

          {full && voteBlock}

          {full && footer}
        </div>
      </article>

    </>
  );
}
