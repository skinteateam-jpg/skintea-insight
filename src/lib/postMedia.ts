// How a post's photos and its one link are laid out on the card (2026-12-16, stage 2b), and what a link check means.
// Pure: the card, the grids and the server all read these rules, so they stay testable in one place.
import { linkMediaRef, PLATFORM_LABEL, LINK_PLATFORMS, type LinkPlatform } from "./postLink";
import type { LinkOwner } from "./postKind";

export const LINK_STATUSES = ["ok", "removed", "unknown"] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];
export const COVER_BUCKET = "social-thumbnails";
export const REMOVED_NOTE = "Original post was removed";

/** Where a post's cover is stored; the database only accepts this path for the post. */
export function coverPathFor(postId: string): string {
  return `posts/${postId}.jpg`;
}

/** The public address of a stored cover; null without a path. A removed original never has one. */
export function coverUrl(storageBaseUrl: string | null | undefined, path: string | null | undefined, status?: string | null): string | null {
  const base = (storageBaseUrl ?? "").replace(/\/+$/, "");
  const clean = (path ?? "").trim();
  if (!base || !clean || status === "removed") return null;
  return `${base}/storage/v1/object/public/${COVER_BUCKET}/${clean}`;
}

/**
 * What a server check of the original means. `removed` only on a definite answer (404 / 401 / 403; YouTube also
 * answers 400 for a video that does not exist); `ok` when details were read; anything else is `unknown` and is
 * never treated as removed.
 */
export function linkStatusFromCheck(input: { platform: string; httpStatus: number | null; hasDetails: boolean }): LinkStatus {
  const gone = input.httpStatus === 404 || input.httpStatus === 401 || input.httpStatus === 403
    || (input.platform === "youtube" && input.httpStatus === 400);
  if (gone) return "removed";
  return input.hasDetails ? "ok" : "unknown";
}

export type PostLinkInput = {
  url: string | null;
  platform: string | null;
  owner: string | null;
  status: string | null;
  /** Public address of the stored cover, or null. */
  coverUrl: string | null;
  author: string | null;
  title: string | null;
};

export type VideoMedia = {
  platform: LinkPlatform;
  url: string;
  coverUrl: string | null;
  embedUrl: string;
  /**
   * autoplay: plays muted while on screen (TikTok, YouTube Shorts). tap: the cover loads the player when tapped
   * (YouTube long videos, Instagram). inline: Instagram's own embed, shown when no cover could be stored.
   */
  mode: "autoplay" | "tap" | "inline";
};

export type MediaSlide =
  | { type: "photo"; url: string }
  | { type: "video"; video: VideoMedia }
  | { type: "tile" };

export type QuoteBox = {
  /** null when the original has no player and no cover to show (for example an unresolved short link). */
  video: VideoMedia | null;
  /** "@author · Platform", or just the platform when the author is not known. */
  byline: string;
  title: string | null;
};

export type PostMediaLayout = {
  /** The main media area in order. Empty only for someone else's link without own photos: the quote box is the media. */
  slides: MediaSlide[];
  /** Someone else's link that is still up: the bordered box under the caption. */
  quote: QuoteBox | null;
  /** The small way to open the original: "Open on TikTok ›", or "from X ›" for X and Threads. */
  source: { label: string; url: string } | null;
  /** "Original post was removed", only on someone else's removed link. */
  note: string | null;
  /** Heading of the products box on someone else's link; null keeps the usual one. */
  productsHeading: string | null;
};

function embedFor(platform: LinkPlatform, url: string, hasCover: boolean): Pick<VideoMedia, "embedUrl" | "mode"> | null {
  const ref = linkMediaRef(url, platform);
  if (!ref) return null;
  if (platform === "tiktok") {
    return { embedUrl: `https://www.tiktok.com/player/v1/${ref.id}?autoplay=1&muted=1&loop=1&rel=0&music_info=0&description=0`, mode: "autoplay" };
  }
  if (platform === "youtube") {
    return ref.isShort
      ? { embedUrl: `https://www.youtube.com/embed/${ref.id}?autoplay=1&mute=1&playsinline=1&loop=1&playlist=${ref.id}&enablejsapi=1`, mode: "autoplay" }
      : { embedUrl: `https://www.youtube.com/embed/${ref.id}?autoplay=1&playsinline=1&enablejsapi=1`, mode: "tap" };
  }
  if (platform === "instagram") {
    return { embedUrl: `https://www.instagram.com/${ref.instagramKind === "p" ? "p" : "reel"}/${ref.id}/embed`, mode: hasCover ? "tap" : "inline" };
  }
  return null;
}

/** The layout of one post's media. Pure. */
export function postMediaLayout(input: { photos: readonly string[]; link: PostLinkInput | null }): PostMediaLayout {
  const photoSlides: MediaSlide[] = input.photos.map((url) => ({ type: "photo", url }));
  const ownMedia = photoSlides.length ? photoSlides : [{ type: "tile" } as MediaSlide];
  const plain: PostMediaLayout = { slides: ownMedia, quote: null, source: null, note: null, productsHeading: null };

  const link = input.link;
  const url = (link?.url ?? "").trim();
  const platform = (LINK_PLATFORMS as readonly string[]).includes(link?.platform ?? "") ? (link?.platform as LinkPlatform) : null;
  if (!link || !platform || !url.startsWith("https://")) return plain;
  const owner: LinkOwner = link.owner === "other" ? "other" : "mine";

  // Removed or private original: no cover, no player, no way to open it. Everything the poster wrote stays.
  if (link.status === "removed") {
    return owner === "other" ? { ...plain, note: REMOVED_NOTE } : plain;
  }

  const label = PLATFORM_LABEL[platform];
  // X and Threads are never embedded.
  if (platform === "x" || platform === "threads") {
    return { ...plain, source: { label: `from ${label} ›`, url } };
  }

  const cover = (link.coverUrl ?? "").trim() || null;
  const embed = embedFor(platform, url, !!cover);
  const video: VideoMedia | null = embed ? { platform, url, coverUrl: cover, ...embed } : null;
  const source = { label: `Open on ${label} ›`, url };

  if (owner === "other") {
    const author = (link.author ?? "").trim();
    const ref = linkMediaRef(url, platform);
    return {
      slides: photoSlides,
      quote: { video, byline: author ? `${author} · ${label}` : label, title: (link.title ?? "").trim() || null },
      source,
      note: null,
      productsHeading: platform === "instagram" && ref?.instagramKind === "p" ? "In this post" : "In this video",
    };
  }

  // Own link: photos first, the video is the last slide. Without a playable original the post keeps its own media.
  if (!video) return { ...plain, source };
  return { slides: [...photoSlides, { type: "video", video }], quote: null, source, note: null, productsHeading: null };
}

/** The picture a grid shows for a post: its first own photo, else the stored cover; never a player. Pure. */
export function gridThumbnail(photos: readonly string[] | null | undefined, cover: string | null | undefined): string | null {
  return photos?.[0]?.trim() || (cover ?? "").trim() || null;
}

/** Which video plays: the most visible one that is at least 60% on screen; none when motion is reduced. Pure. */
export function pickPlayingVideo(visible: readonly { id: string; ratio: number }[], reducedMotion: boolean): string | null {
  if (reducedMotion) return null;
  let best: { id: string; ratio: number } | null = null;
  for (const entry of visible) if (entry.ratio >= 0.6 && (!best || entry.ratio > best.ratio)) best = entry;
  return best?.id ?? null;
}
