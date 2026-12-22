/* The post grid (stage 6, 2026-12-18): the Tea page, profiles and look pages all show posts this way.
 * A post with a picture (its own photo, else the stored cover of its link) is a picture tile; Question is labeled even
 * then. A post without one is a text tile with its label, its own words, and "from X" for an X or Threads link. */
import { useSessionUser } from "@/lib/session";
import { blocksReadyFor, useBlockedIds } from "@/lib/blocks";
import { Link } from "@tanstack/react-router";
import { BORDER, CAPTION, CRIMSON, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { coverUrl, gridThumbnail } from "@/lib/postMedia";
import { tileLabel, tileSource, tileText } from "@/lib/teaGrid";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export type GridPost = {
  id: string;
  /** The author; posts by people the viewer blocked are left out of every grid (2026-12-21). */
  userId?: string | null;
  kind: string | null;
  title: string | null;
  body?: string | null;
  photoUrls?: readonly string[] | null;
  linkCoverPath?: string | null;
  linkStatus?: string | null;
  linkPlatform?: string | null;
  /** The kind of page the post joined (look / tip), for someone else's link's label. */
  pageKind?: string | null;
  /** Stage 8: shown only on the author's own grid; Skintea hid it after a report. */
  hidden?: boolean;
};

export function gridPicture(post: GridPost): string | null {
  return gridThumbnail((post.photoUrls ?? []).filter((url) => typeof url === "string" && url.trim()), coverUrl(SUPABASE_URL, post.linkCoverPath, post.linkStatus));
}

function LabelChip({ label, onPicture }: { label: string; onPicture: boolean }) {
  return (
    <span style={{
      fontSize: 10, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", lineHeight: 1,
      color: onPicture ? WARM_WHITE : CRIMSON, background: onPicture ? CRIMSON : "transparent",
      padding: onPicture ? "4px 6px" : 0, borderRadius: 4,
    }}>{label}</span>
  );
}

export function PostTile({ post }: { post: GridPost }) {
  const picture = gridPicture(post);
  const label = tileLabel(post.kind, !!picture, post.pageKind);
  const text = tileText(post.title, post.body);
  const source = tileSource(post.linkPlatform);
  return (
    <Link to="/tea-products/$postId" params={{ postId: post.id }} aria-label={`${label ? `${label}: ` : ""}${text || "Post"}`}
      style={{ position: "relative", display: "block", aspectRatio: "4 / 5", overflow: "hidden", borderRadius: 6, background: WARM_WHITE, textDecoration: "none", minWidth: 0 }}>
      {post.hidden && <span style={{ position: "absolute", bottom: 6, left: 6, zIndex: 1 }}><LabelChip label="Hidden" onPicture /></span>}
      {picture ? (
        <>
          <img src={picture} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", background: NEUTRAL_FILL }} />
          {label && <span style={{ position: "absolute", top: 6, left: 6 }}><LabelChip label={label} onPicture /></span>}
        </>
      ) : (
        <div style={{ width: "100%", height: "100%", boxSizing: "border-box", border: `1px solid ${BORDER}`, borderRadius: 6, padding: 8, display: "flex", flexDirection: "column", gap: 6, fontFamily: SANS }}>
          {label && <LabelChip label={label} onPicture={false} />}
          <span style={{ flex: 1, minHeight: 0, overflow: "hidden", color: ESPRESSO, fontFamily: "Georgia, serif", fontSize: 13, lineHeight: 1.35, overflowWrap: "anywhere" }}>{text}</span>
          {source && <span style={{ fontSize: 10, color: CAPTION }}>{source}</span>}
        </div>
      )}
    </Link>
  );
}

export default function PostGrid({ posts: all, label }: { posts: readonly GridPost[]; label?: string }) {
  const { userId: viewerId } = useSessionUser();
  const blocked = useBlockedIds(viewerId);
  const posts = blocked.size ? all.filter((p) => !p.userId || !blocked.has(p.userId)) : all;
  // Wait for the block list so a blocked author's tile is never drawn and then removed.
  if (!blocksReadyFor(viewerId)) return <div role="status" aria-label="Loading posts" style={{ minHeight: 120 }} />;
  return (
    <div role="list" aria-label={label} style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4 }}>
      {posts.map((post) => <div key={post.id} role="listitem" style={{ minWidth: 0 }}><PostTile post={post} /></div>)}
    </div>
  );
}
