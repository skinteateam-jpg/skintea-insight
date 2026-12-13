import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark, ChevronLeft, ChevronRight, ExternalLink, Flame, MessageCircle, Share2 } from "lucide-react";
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
  QuoteIcon,
} from "@/components/TalkPostCard";
import type { TalkAction } from "@/components/TalkPostCard";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { buildShopButtons, fetchShopData, logOutboundClick } from "@/lib/retailerShop";
import type { ShopButton } from "@/lib/retailerShop";

export const LOOK_ITEM_COLS =
  "position, product_id, free_name, shade, verdict, is_pr, pin_x, pin_y, pin_photo, products(id, name, brand, image_url, shade_name, product_url, price)";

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
    products: Array.isArray(row.products) ? (row.products[0] ?? null) : row.products,
  };
}

export type LookTeaAction = Pick<
  TalkAction,
  "key" | "label" | "onClick" | "disabled" | "title"
>;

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
  reply?: LookTeaAction;
  quote?: LookTeaAction;
  share?: LookTeaAction;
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
  photos, alt, renderPins,
}: {
  photos: string[];
  alt: string;
  renderPins?: ((photoIndex: number) => React.ReactNode) | undefined;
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

function ProductImage({ item }: { item: LookTeaItem }) {
  const imageUrl = clean(item.products?.image_url);
  return (
    <span
      style={{
        position: "relative",
        display: "block",
        width: 44,
        height: 44,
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

function FullProductRow({ item, first, id }: { item: LookTeaItem; first: boolean; id: string }) {
  const productId = clean(item.product_id);
  const freeName = clean(item.free_name);
  const name = clean(item.products?.name) ?? freeName;
  const brand = clean(item.products?.brand);
  const shade = clean(item.shade) ?? clean(item.products?.shade_name);
  const meta = [brand, shade].filter((part): part is string => Boolean(part)).join(" · ");
  const content = (
    <>
      <span style={{ width: 20, flexShrink: 0, color: CAPTION, fontSize: 13, textAlign: "center" }}>
        {item.position}
      </span>
      <ProductImage item={item} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          {name && <span style={{ color: ESPRESSO, fontSize: 14, fontWeight: 500 }}>{name}</span>}
          {item.is_pr && (
            <span
              style={{
                border: CARD_BORDER,
                borderRadius: 4,
                color: ESPRESSO,
                padding: "1px 4px",
                fontSize: 11,
                lineHeight: 1.3,
                fontWeight: 600,
              }}
            >
              PR
            </span>
          )}
        </span>
        {meta && (
          <span style={{ display: "block", marginTop: 2, color: CAPTION, fontSize: 13 }}>{meta}</span>
        )}
        {!productId && freeName && (
          <span style={{ display: "block", marginTop: 2, color: CAPTION, fontSize: 13 }}>
            Not on Skintea yet
          </span>
        )}
      </span>
      <span
        style={{
          maxWidth: 116,
          flexShrink: 0,
          color: verdictColor(item.verdict),
          fontSize: 13,
          lineHeight: 1.35,
          textAlign: "right",
        }}
      >
        {item.verdict}
      </span>
      <ChevronRight size={18} color={CAPTION} style={{ flexShrink: 0 }} aria-hidden="true" />
    </>
  );
  const rowStyle: React.CSSProperties = {
    minHeight: 68,
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderTop: first ? "none" : CARD_BORDER,
    color: ESPRESSO,
    textDecoration: "none",
  };

  return productId ? (
    <Link
      id={id}
      to="/product-detail/$id"
      params={{ id: productId }}
      onClick={stop}
      style={rowStyle}
    >
      {content}
    </Link>
  ) : (
    <div id={id} style={rowStyle}>
      {content}
    </div>
  );
}

function LookActionButton({ action, icon }: { action: LookTeaAction; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={action.key}
      title={action.title}
      disabled={action.disabled}
      onClick={(event) => {
        event.stopPropagation();
        action.onClick?.();
      }}
      style={{
        minWidth: 44,
        minHeight: 44,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        padding: "0 10px",
        border: "none",
        background: "transparent",
        color: action.disabled ? CAPTION : ESPRESSO,
        opacity: action.disabled ? 0.55 : 1,
        fontFamily: SANS,
        fontSize: 13,
        cursor: action.disabled ? "not-allowed" : "pointer",
      }}
    >
      {icon}
      {action.label && <span>{action.label}</span>}
    </button>
  );
}

function ShopSheet({
  open,
  onOpenChange,
  items,
  viewerId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: LookTeaItem[];
  viewerId: string | null;
}) {
  const [shopStates, setShopStates] = React.useState<Record<string, ShopState>>({});
  const productsToLoad = React.useMemo(() => {
    const byId = new Map<string, LookTeaItem>();
    for (const item of items) {
      const productId = clean(item.product_id);
      if (productId && !byId.has(productId)) byId.set(productId, item);
    }
    return [...byId.values()];
  }, [items]);

  React.useEffect(() => {
    if (!open) return;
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
          if (active) {
            setShopStates((current) => ({
              ...current,
              [productId]: { status: "loaded", buttons },
            }));
          }
        } catch {
          if (active) {
            setShopStates((current) => ({
              ...current,
              [productId]: { status: "error", buttons: [] },
            }));
          }
        }
      })();
    }

    return () => {
      active = false;
    };
  }, [open, productsToLoad]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85vh] overflow-y-auto shadow-none [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center"
        style={{
          background: CARD_WHITE,
          borderColor: BORDER,
          color: ESPRESSO,
          fontFamily: SANS,
        }}
      >
        <SheetHeader>
          <SheetTitle style={{ color: ESPRESSO, fontFamily: SANS, fontSize: 18 }}>
            Shop this look
          </SheetTitle>
        </SheetHeader>
        <div style={{ marginTop: 8 }}>
          {items.map((item) => {
            const productId = clean(item.product_id);
            if (!productId) return null;
            const name = clean(item.products?.name) ?? clean(item.free_name);
            const shade = clean(item.shade) ?? clean(item.products?.shade_name);
            const state = shopStates[productId];
            return (
              <section key={item.position} style={{ borderTop: CARD_BORDER, padding: "16px 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <ProductImage item={item} />
                  <div style={{ minWidth: 0 }}>
                    {name && <div style={{ color: ESPRESSO, fontSize: 14, fontWeight: 500 }}>{name}</div>}
                    {shade && <div style={{ marginTop: 2, color: CAPTION, fontSize: 13 }}>{shade}</div>}
                  </div>
                </div>
                <div style={{ marginTop: 12 }}>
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
                            minHeight: 44,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            border: CARD_BORDER,
                            borderRadius: 999,
                            background: WARM_WHITE,
                            color: ESPRESSO,
                            padding: "0 14px",
                            textDecoration: "none",
                            fontSize: 13,
                            fontWeight: 500,
                          }}
                        >
                          {button.linkType === "search" ? `Search ${button.name}` : button.name}
                          <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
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
  reply,
  quote,
  share,
  social,
  footer = null,
}: LookTeaCardProps) {
  const [shopOpen, setShopOpen] = React.useState(false);
  const instanceId = React.useId();
  const orderedItems = React.useMemo(
    () => [...items].sort((a, b) => a.position - b.position),
    [items],
  );
  const shopItems = React.useMemo(
    () => orderedItems.filter((item) => clean(item.product_id)),
    [orderedItems],
  );
  const full = variant === "full";
  const skin = normalizeSkin(post.skin_type);
  const handle = clean(post.username);
  const href = handle ? clean(authorHref) : null;
  const photos = (post.photo_urls ?? []).map((url) => clean(url)).filter((url): url is string => !!url);
  const title = clean(post.title);
  const loved = clean(post.loved);
  const watchOut = clean(post.watch_out);
  const body = clean(post.body);
  const time = full ? shortAgo(post.created_at) : null;
  const plainLine = [skin ? SKIN_PLAIN[skin] : null, time].filter(Boolean).join(" · ");
  const tag = clean(post.tag);
  const hashtags = (post.hashtags ?? [])
    .map((value) => clean(value)?.replace(/^#+/, "") ?? null)
    .filter((value): value is string => Boolean(value));
  const rowId = (position: number) => `${instanceId}-look-item-${position}`;

  return (
    <>
      <article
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
            renderPins={full ? (photoIndex) => orderedItems.map((item) => {
              if (item.pin_x === null || item.pin_y === null || item.pin_photo !== photoIndex) return null;
              if (!Number.isFinite(item.pin_x) || !Number.isFinite(item.pin_y)) return null;
              return (
                <button
                  key={item.position}
                  type="button"
                  aria-label={`Go to item ${item.position}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    document.getElementById(rowId(item.position))?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                  }}
                  style={{
                    position: "absolute",
                    left: `${item.pin_x * 100}%`,
                    top: `${item.pin_y * 100}%`,
                    width: 44,
                    height: 44,
                    transform: "translate(-50%, -50%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: "none",
                    background: "transparent",
                    padding: 0,
                    cursor: "pointer",
                  }}
                >
                  <span
                    style={{
                      width: 26,
                      height: 26,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: `1px solid ${BORDER}`,
                      borderRadius: "50%",
                      background: CARD_WHITE,
                      color: ESPRESSO,
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    {item.position}
                  </span>
                </button>
              );
            }) : undefined}
          />
        )}

        {social && <SocialRow social={social} saved={saved} onSave={onSave} />}

        <div style={{ padding: 14 }}>
          {title && (
            <h2
              style={{
                margin: 0,
                color: ESPRESSO,
                fontSize: full ? 20 : 15,
                fontWeight: full ? 600 : 500,
                lineHeight: 1.35,
              }}
            >
              {title}
            </h2>
          )}

          {full && (tag || hashtags.length > 0) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {tag && (
                <span
                  style={{
                    border: CARD_BORDER,
                    borderRadius: 999,
                    background: WARM_WHITE,
                    color: ESPRESSO,
                    padding: "5px 10px",
                    fontSize: 13,
                  }}
                >
                  {tag}
                </span>
              )}
              {hashtags.map((hashtag, index) => (
                <span
                  key={`${hashtag}-${index}`}
                  style={{
                    border: CARD_BORDER,
                    borderRadius: 999,
                    background: WARM_WHITE,
                    color: CAPTION,
                    padding: "5px 10px",
                    fontSize: 13,
                  }}
                >
                  #{hashtag.replace(/^#+/, "")}
                </span>
              ))}
            </div>
          )}

          {!full && orderedItems.length > 0 && (
            <div style={{ marginTop: title ? 12 : 0 }}>
              <FeedProductStrip items={orderedItems} />
            </div>
          )}

          {!full && watchOut && (
            <div
              style={{
                display: "flex",
                marginTop: 12,
                color: ESPRESSO,
                fontSize: 13,
                lineHeight: 1.4,
                whiteSpace: "nowrap",
              }}
            >
              <span style={{ flexShrink: 0, color: CRIMSON, fontWeight: 500 }}>Watch out:&nbsp;</span>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{watchOut}</span>
            </div>
          )}

          {full && orderedItems.length > 0 && (
            <div
              style={{
                marginTop: 14,
                overflow: "hidden",
                border: CARD_BORDER,
                borderRadius: 10,
              }}
            >
              {orderedItems.map((item, index) => (
                <FullProductRow
                  key={item.position}
                  item={item}
                  first={index === 0}
                  id={rowId(item.position)}
                />
              ))}
            </div>
          )}

          {full && loved && (
            <p style={{ margin: "14px 0 0", color: ESPRESSO, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>
              <span style={{ fontWeight: 600 }}>Loved:&nbsp;</span>
              {loved}
            </p>
          )}

          {full && watchOut && (
            <p style={{ margin: "10px 0 0", color: ESPRESSO, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>
              <span style={{ color: CRIMSON, fontWeight: 600 }}>Watch out:&nbsp;</span>
              {watchOut}
            </p>
          )}

          {full && body && (
            <p style={{ margin: "14px 0 0", color: ESPRESSO, fontSize: 15, lineHeight: 1.55, whiteSpace: "pre-line" }}>
              {body}
            </p>
          )}

          {full && (
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onSave();
                }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  border: `1px solid ${ESPRESSO}`,
                  borderRadius: 999,
                  background: saved ? WARM_WHITE : ESPRESSO,
                  color: saved ? ESPRESSO : WARM_WHITE,
                  fontFamily: SANS,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                <Bookmark size={17} fill={saved ? ESPRESSO : "none"} aria-hidden="true" />
                Save look
              </button>
              {shopItems.length > 0 && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setShopOpen(true);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    border: CARD_BORDER,
                    borderRadius: 999,
                    background: WARM_WHITE,
                    color: ESPRESSO,
                    fontFamily: SANS,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  Shop {shopItems.length} {shopItems.length === 1 ? "item" : "items"}
                </button>
              )}
            </div>
          )}

          {full && voteBlock}

          {full && (reply || quote || share) && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                marginTop: 10,
                paddingTop: 6,
                borderTop: CARD_BORDER,
              }}
            >
              {reply && <LookActionButton action={reply} icon={<MessageCircle size={18} aria-hidden="true" />} />}
              {quote && <LookActionButton action={quote} icon={<QuoteIcon size={18} />} />}
              {share && <LookActionButton action={share} icon={<Share2 size={18} aria-hidden="true" />} />}
            </div>
          )}

          {full && footer}
        </div>
      </article>

      {full && shopItems.length > 0 && (
        <ShopSheet
          open={shopOpen}
          onOpenChange={setShopOpen}
          items={shopItems}
          viewerId={viewerId}
        />
      )}
    </>
  );
}
