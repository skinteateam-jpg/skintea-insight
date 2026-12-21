// The one optional link on a post (2026-12-16): which hosts are accepted, how the address is cleaned before it is
// stored, and what stops a post with a link from being sent. Pure; the database repeats the platform and owner rules.
import type { LinkOwner } from "./postKind";

export const LINK_PLATFORMS = ["instagram", "tiktok", "youtube", "x", "threads"] as const;
export type LinkPlatform = (typeof LINK_PLATFORMS)[number];

export const PLATFORM_LABEL: Readonly<Record<LinkPlatform, string>> = {
  instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", threads: "Threads",
};

const HOST_PLATFORM: Readonly<Record<string, LinkPlatform>> = {
  "instagram.com": "instagram",
  "tiktok.com": "tiktok",
  "vm.tiktok.com": "tiktok",
  "vt.tiktok.com": "tiktok",
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "x.com": "x",
  "twitter.com": "x",
  "threads.net": "threads",
  "threads.com": "threads",
};

export const LINK_UNSUPPORTED = "This link isn't supported yet";
export const LINK_OTHER_X_THREADS = "You can only post your own X or Threads posts.";
export const LINK_OWNER_NEEDED = "Say whether the link is yours";

export type ParsedLink =
  | { status: "empty" }
  | { status: "unsupported" }
  | { status: "ok"; url: string; platform: LinkPlatform };

/** Cleans a pasted link: https, no fragment, no query parameters except YouTube's video id. */
export function parsePostLink(input: string | null | undefined): ParsedLink {
  const raw = (input ?? "").trim();
  if (!raw) return { status: "empty" };
  if (/\s/.test(raw)) return { status: "unsupported" };
  let parsed: URL;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { status: "unsupported" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { status: "unsupported" };
  if (parsed.username || parsed.password || parsed.port) return { status: "unsupported" };
  const host = parsed.hostname.toLowerCase();
  const platform = HOST_PLATFORM[host.replace(/^(www|m|mobile)\./, "")];
  if (!platform) return { status: "unsupported" };
  const path = parsed.pathname.replace(/\/+$/, "");
  const video = platform === "youtube" ? parsed.searchParams.get("v") : null;
  if (!path && !video) return { status: "unsupported" };
  const url = `https://${host}${path || "/"}${video ? `?v=${encodeURIComponent(video)}` : ""}`;
  if (url.length > 2000) return { status: "unsupported" };
  return { status: "ok", url, platform };
}

/** What about the link stops the post, in the poster's words; null when the link is fine or there is none. */
export function linkProblem(link: ParsedLink, owner: LinkOwner | null): string | null {
  if (link.status === "empty") return null;
  if (link.status === "unsupported") return LINK_UNSUPPORTED;
  if (!owner) return LINK_OWNER_NEEDED;
  if (owner === "other" && (link.platform === "x" || link.platform === "threads")) return LINK_OTHER_X_THREADS;
  return null;
}

/** What a cleaned link points at, for players and embeds. `instagramKind` tells a photo post (/p/) from a reel. */
export type LinkMediaRef = { id: string; isShort: boolean; instagramKind: "p" | "reel" | null };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** The video or post id inside a stored link; null when the link names none (short links, profiles, X, Threads). Pure. */
export function linkMediaRef(url: string | null | undefined, platform: string | null | undefined): LinkMediaRef | null {
  let parsed: URL;
  try {
    parsed = new URL((url ?? "").trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (platform === "tiktok") {
    if (host !== "tiktok.com") return null;
    const at = parts.indexOf("video");
    const id = at >= 0 ? parts[at + 1] : undefined;
    return id && /^\d{5,25}$/.test(id) ? { id, isShort: false, instagramKind: null } : null;
  }
  if (platform === "youtube") {
    let id: string | null | undefined;
    let isShort = false;
    if (host === "youtu.be") id = parts[0];
    else if (host === "youtube.com") {
      if (parts[0] === "watch") id = parsed.searchParams.get("v");
      else if (parts[0] === "shorts") { id = parts[1]; isShort = true; }
      else if (parts[0] === "embed" || parts[0] === "live") id = parts[1];
    }
    return id && YOUTUBE_ID.test(id) ? { id, isShort, instagramKind: null } : null;
  }
  if (platform === "instagram") {
    if (host !== "instagram.com") return null;
    const at = parts.findIndex((part) => part === "p" || part === "reel" || part === "reels" || part === "tv");
    const id = at >= 0 ? parts[at + 1] : undefined;
    if (!id || !/^[A-Za-z0-9_-]{5,40}$/.test(id)) return null;
    return { id, isShort: false, instagramKind: parts[at] === "p" ? "p" : "reel" };
  }
  return null;
}
