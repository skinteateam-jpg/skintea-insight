/* The Tea page feed (Chi, 2026-12-26): two columns of uneven height, a full width Spill after every 6 cards.
 * A picture card is the cover (4:5), the title and one verdict line; a text card is tinted, at least half a picture card tall.
 * A small dot marks posts by someone with the viewer's own skin type. Order and layout rules are in src/lib/teaFeed.ts. */
import { Link } from "@tanstack/react-router";
import { BORDER, CAPTION, CRIMSON, ESPRESSO, NEUTRAL_FILL, SANS } from "@/components/TalkPostCard";
import { gridPicture, type GridPost } from "@/components/PostGrid";
import { tileLabel, tileSource, tileText } from "@/lib/teaGrid";
import { arrangeFeed, masonryColumns, sameSkinType } from "@/lib/teaFeed";

export const TEXT_CARD_FILL = "#FAF3EC";

export type FeedPost = GridPost & {
  username: string | null;
  skinType: string | null;
  /** cardVerdict(): the post's own verdict, the one product's, or "N products rated". null shows no line. */
  verdict: string | null;
  /** Fire and comment totals not loaded yet are null, never 0. */
  comments: number | null;
};

const skinLabel = (skin: string | null) => (skin ? skin.trim().replace(/^./, (c) => c.toUpperCase()) : null);

function SkinDot() {
  return <span role="img" aria-label="Your skin type" title="Your skin type" style={{ color: CRIMSON, marginLeft: 6, fontSize: 14, lineHeight: 1 }}>•</span>;
}

function FooterLine({ post, mine }: { post: FeedPost; mine: boolean }) {
  if (post.kind === "D1") {
    if (post.comments === null) return null;
    return <span style={{ fontSize: 12, color: CAPTION }}>{post.comments === 0 ? "Be the first to answer" : `${post.comments} ${post.comments === 1 ? "reply" : "replies"}`}{mine && <SkinDot />}</span>;
  }
  if (!post.verdict && !mine) return null;
  return <span style={{ fontSize: 12, fontWeight: 500, color: ESPRESSO, display: "flex", alignItems: "center" }}>{post.verdict}{mine && <SkinDot />}</span>;
}

function PictureCard({ post, picture, mine }: { post: FeedPost; picture: string; mine: boolean }) {
  const label = tileLabel(post.kind);
  const title = tileText(post.title, post.body, 80);
  return (
    <Link to="/tea-products/$postId" params={{ postId: post.id }} aria-label={`${label ? `${label}: ` : ""}${title || "Post"}`}
      style={{ display: "flex", flexDirection: "column", gap: 4, textDecoration: "none", color: ESPRESSO, fontFamily: SANS, minWidth: 0 }}>
      <span style={{ position: "relative", display: "block", aspectRatio: "4 / 5", borderRadius: 12, overflow: "hidden", background: NEUTRAL_FILL }}>
        <img src={picture} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        {label && <span style={{ position: "absolute", top: 8, left: 8, fontSize: 10, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "#FFFCF8", background: CRIMSON, padding: "4px 6px", borderRadius: 4 }}>{label}</span>}
      </span>
      {title && <span style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.3, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{title}</span>}
      <FooterLine post={post} mine={mine} />
    </Link>
  );
}

function TextCard({ post, mine }: { post: FeedPost; mine: boolean }) {
  const label = tileLabel(post.kind);
  const title = (post.title ?? "").trim();
  const body = (post.body ?? "").replace(/\s+/g, " ").trim();
  const heading = title || tileText(null, body, 140);
  const source = tileSource(post.linkPlatform);
  return (
    <Link to="/tea-products/$postId" params={{ postId: post.id }} aria-label={`${label ? `${label}: ` : ""}${heading || "Post"}`}
      style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 112, boxSizing: "border-box", padding: 12, borderRadius: 12, background: TEXT_CARD_FILL, border: `1px solid ${BORDER}`, textDecoration: "none", color: ESPRESSO, fontFamily: SANS, minWidth: 0 }}>
      {label && <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: CRIMSON }}>{label}</span>}
      <span style={{ fontFamily: "Georgia, serif", fontSize: 16, lineHeight: 1.3, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{heading}</span>
      {title && body && post.kind !== "D1" && (
        <span style={{ fontSize: 12, lineHeight: 1.4, color: CAPTION, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{body}</span>
      )}
      <span style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 2, paddingTop: 4 }}>
        {source && <span style={{ fontSize: 11, color: CAPTION }}>{source}</span>}
        <FooterLine post={post} mine={mine} />
      </span>
    </Link>
  );
}

function WideSpill({ post }: { post: FeedPost }) {
  const words = tileText(post.title, post.body, 160);
  const who = [post.username ? `@${post.username}` : null, skinLabel(post.skinType)].filter(Boolean).join(" · ");
  return (
    <Link to="/tea-products/$postId" params={{ postId: post.id }} aria-label={words || "Spill"}
      style={{ display: "flex", flexDirection: "column", gap: 12, margin: "8px -16px", padding: "28px 20px 24px", background: ESPRESSO, color: "#FFFCF8", textDecoration: "none", fontFamily: SANS }}>
      <span style={{ fontFamily: "Georgia, serif", fontSize: 26, lineHeight: 1.2, overflowWrap: "anywhere" }}>“{words}”</span>
      {who && <span style={{ fontSize: 13 }}>{who}</span>}
    </Link>
  );
}

// Rough relative heights, only to choose the shorter column; the real heights come from the browser.
const estimate = (post: FeedPost, picture: string | null) => {
  if (picture) return 1.45;
  const words = tileText(post.title, post.body, 200).length;
  return 0.6 + Math.min(words, 160) / 400;
};

export default function TeaFeedGrid({ posts, viewerSkinType, label, complete = true }: { posts: readonly FeedPost[]; viewerSkinType: string | null; label?: string; complete?: boolean }) {
  const byId = new Map(posts.map((post) => [post.id, post]));
  const pictures = new Map(posts.map((post) => [post.id, gridPicture(post)]));
  const blocks = arrangeFeed(posts.map((post) => ({ id: post.id, hasPicture: !!pictures.get(post.id), isSpill: post.kind === "D2" })), complete);
  return (
    <div role="list" aria-label={label} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {blocks.map((block, index) => {
        if (block.type === "wide") {
          const post = byId.get(block.id);
          return post ? <div key={`w-${post.id}`} role="listitem"><WideSpill post={post} /></div> : null;
        }
        const cards = block.cards.map((id) => byId.get(id)).filter((p): p is FeedPost => !!p);
        const columns = masonryColumns(cards, (post) => estimate(post, pictures.get(post.id) ?? null));
        return (
          <div key={`g-${index}-${block.cards[0]}`} style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, alignItems: "start" }}>
            {columns.map((column, side) => (
              <div key={side} style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
                {column.map((post) => {
                  const picture = pictures.get(post.id) ?? null;
                  const mine = sameSkinType(viewerSkinType, post.skinType);
                  return (
                    <div key={post.id} role="listitem" style={{ minWidth: 0 }}>
                      {picture ? <PictureCard post={post} picture={picture} mine={mine} /> : <TextCard post={post} mine={mine} />}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
