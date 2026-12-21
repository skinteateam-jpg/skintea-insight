// Server-only: reads a post link's details (author, title, cover), stores the cover and records the link's status.
// The browser never decides any of this; it can only ask for a re-check. A failure here never affects the post.
import { linkMediaRef, parsePostLink, type LinkPlatform } from "./postLink";
import { COVER_BUCKET, coverPathFor, linkStatusFromCheck, type LinkStatus } from "./postMedia";

const MAX_COVER_BYTES = 5 * 1024 * 1024;
const MAX_PAGE_CHARS = 1_500_000;
const TIMEOUT_MS = 8000;
// Read as a link-preview crawler: TikTok and Instagram serve their og: tags to those.
const PREVIEW_AGENT = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const COVER_HOST_SUFFIXES = ["tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "i.ytimg.com", "cdninstagram.com", "fbcdn.net"];
const TIKTOK_HOSTS = ["tiktok.com"];

function hostMatches(host: string, suffixes: readonly string[]): boolean {
  const lower = host.toLowerCase();
  return suffixes.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`));
}

/** A cover is downloaded only from https on the platforms' own image hosts. Pure. */
export function isAllowedCoverUrl(raw: string | null | undefined): boolean {
  try {
    const url = new URL(raw ?? "");
    return url.protocol === "https:" && !url.username && !url.password && !url.port && hostMatches(url.hostname, COVER_HOST_SUFFIXES);
  } catch {
    return false;
  }
}

/** A short link may only redirect within TikTok. Pure. */
export function isTikTokUrl(raw: string | null | undefined): boolean {
  try {
    const url = new URL(raw ?? "");
    return url.protocol === "https:" && !url.username && !url.password && !url.port && hostMatches(url.hostname, TIKTOK_HOSTS);
  } catch {
    return false;
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** The og: tags of a page, decoded. Pure. */
export function parseOgTags(html: string): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const property = /\bproperty=["']og:([a-z:_]+)["']/i.exec(tag)?.[1];
    const content = /\bcontent=["']([^"']*)["']/i.exec(tag)?.[1];
    if (property && content !== undefined && !(property in tags)) tags[property] = decodeEntities(content).trim();
  }
  return tags;
}

const short = (text: string | null | undefined, max: number): string | null => {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, max) : null;
};

/** Instagram's og:title reads `Name on Instagram: "caption"`. Pure. */
export function splitInstagramTitle(ogTitle: string | null | undefined): { author: string | null; title: string | null } {
  const text = (ogTitle ?? "").trim();
  const match = /^(.*?) on Instagram(?::\s*[“"]?([\s\S]*?)[”"]?)?$/.exec(text);
  if (!match) return { author: null, title: short(text, 300) };
  return { author: short(match[1], 80), title: short(match[2], 300) };
}

/** A TikTok author as shown on the card, from the link itself ("@handle"). Pure. */
export function tiktokHandle(url: string): string | null {
  try {
    const handle = new URL(url).pathname.split("/").find((part) => part.startsWith("@"));
    return handle && /^@[A-Za-z0-9._]{1,40}$/.test(handle) ? handle : null;
  } catch {
    return null;
  }
}

export type LinkDetails = {
  /** The link to store: a resolved short link, otherwise unchanged. */
  url: string;
  author: string | null;
  title: string | null;
  thumbnailUrl: string | null;
  isShort: boolean;
  status: LinkStatus;
  /** Which read gave the details, for the build report: "oembed", "page" or null. */
  source: "oembed" | "page" | null;
};

async function get(url: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return null;
  }
}

async function readOembed(endpoint: string): Promise<{ httpStatus: number | null; data: Record<string, unknown> | null }> {
  const res = await get(endpoint, { headers: { accept: "application/json" } });
  if (!res) return { httpStatus: null, data: null };
  if (!res.ok) return { httpStatus: res.status, data: null };
  try {
    const data = (await res.json()) as unknown;
    return { httpStatus: res.status, data: data && typeof data === "object" ? (data as Record<string, unknown>) : null };
  } catch {
    return { httpStatus: res.status, data: null };
  }
}

async function readPageTags(url: string): Promise<Record<string, string> | null> {
  const res = await get(url, { headers: { "user-agent": PREVIEW_AGENT, accept: "text/html" }, redirect: "follow" });
  if (!res || !res.ok) return null;
  try {
    return parseOgTags((await res.text()).slice(0, MAX_PAGE_CHARS));
  } catch {
    return null;
  }
}

/** vm.tiktok.com and tiktok.com/t/ links: follow at most 3 redirects, TikTok hosts only. */
async function resolveTikTok(url: string): Promise<string> {
  // Always hand back the cleaned link (no sharer code or tracking query), 2026-12-20.
  const clean = (u: string) => { const parsed = parsePostLink(u); return parsed.status === "ok" ? parsed.url : u; };
  let current = url;
  for (let hop = 0; hop < 3; hop++) {
    if (linkMediaRef(current, "tiktok")) return clean(current);
    const res = await get(current, { redirect: "manual", headers: { "user-agent": PREVIEW_AGENT } });
    const location = res?.headers.get("location");
    if (!res || res.status < 300 || res.status >= 400 || !location) break;
    let next: string;
    try { next = new URL(location, current).toString(); } catch { break; }
    if (!isTikTokUrl(next)) break;
    current = next;
  }
  const cleaned = parsePostLink(current);
  return cleaned.status === "ok" && cleaned.platform === "tiktok" && linkMediaRef(cleaned.url, "tiktok") ? cleaned.url : url;
}

/** The link a post and its page are stored under: a short TikTok link becomes the video's own cleaned link, so a
 *  short and a full link of one video share one page. Other links are returned as they are. Never throws. */
export async function resolveLinkUrl(url: string, platform: LinkPlatform): Promise<string> {
  try { return platform === "tiktok" ? await resolveTikTok(url) : url; } catch { return url; }
}

/** TikTok's page title when it has nothing real to say ("Watch the full video now! TikTok · Name"). Pure. */
export function isGenericTikTokTitle(title: string | null | undefined): boolean {
  const text = (title ?? "").trim();
  return !text || /^watch the full video/i.test(text) || /^TikTok\s*[·-]/i.test(text) || /^TikTok\s*-\s*Make Your Day$/i.test(text);
}

/** The creator's display name from TikTok's generic page title ("… TikTok · Selcan Gürel" → "Selcan Gürel"). Pure. */
export function tiktokNameFromTitle(title: string | null | undefined): string | null {
  const match = /TikTok\s*·\s*(.+)$/i.exec((title ?? "").trim());
  const name = match?.[1]?.trim() ?? "";
  return name && name.length <= 80 ? name : null;
}

/** An Instagram handle from the page's own address ("https://www.instagram.com/rhode/reel/…" → "@rhode"). Pure. */
export function instagramHandle(url: string | null | undefined): string | null {
  try {
    const first = new URL(url ?? "").pathname.split("/").filter(Boolean)[0] ?? "";
    if (!first || ["p", "reel", "reels", "tv", "stories", "explore"].includes(first.toLowerCase())) return null;
    return /^[A-Za-z0-9._]{1,30}$/.test(first) ? `@${first}` : null;
  } catch {
    return null;
  }
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** Reads what can be read about a link. Never throws. */
export async function fetchLinkDetails(storedUrl: string, platform: LinkPlatform): Promise<LinkDetails> {
  const none = (url: string, status: LinkStatus = "unknown"): LinkDetails =>
    ({ url, author: null, title: null, thumbnailUrl: null, isShort: false, status, source: null });
  try {
    if (platform === "x" || platform === "threads") return none(storedUrl);

    if (platform === "youtube") {
      const ref = linkMediaRef(storedUrl, platform);
      const oembed = await readOembed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(storedUrl)}`);
      const thumbnail = text(oembed.data?.["thumbnail_url"]);
      const hasDetails = !!oembed.data && (!!thumbnail || !!text(oembed.data["title"]));
      return {
        url: storedUrl,
        author: short(text(oembed.data?.["author_name"]), 80),
        title: short(text(oembed.data?.["title"]), 300),
        thumbnailUrl: isAllowedCoverUrl(thumbnail) ? thumbnail : null,
        isShort: !!ref?.isShort,
        status: linkStatusFromCheck({ platform, httpStatus: oembed.httpStatus, hasDetails }),
        source: hasDetails ? "oembed" : null,
      };
    }

    if (platform === "tiktok") {
      const url = await resolveTikTok(storedUrl);
      const oembed = await readOembed(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
      const oThumb = text(oembed.data?.["thumbnail_url"]);
      if (oembed.data && isAllowedCoverUrl(oThumb)) {
        const name = short(text(oembed.data["author_unique_id"]), 40);
        return {
          url, author: tiktokHandle(url) ?? (name ? `@${name}` : short(text(oembed.data["author_name"]), 80)),
          title: isGenericTikTokTitle(text(oembed.data["title"])) ? null : short(text(oembed.data["title"]), 300), thumbnailUrl: oThumb, isShort: false,
          status: linkStatusFromCheck({ platform, httpStatus: oembed.httpStatus, hasDetails: true }), source: "oembed",
        };
      }
      const status = linkStatusFromCheck({ platform, httpStatus: oembed.httpStatus, hasDetails: false });
      if (status === "removed" || !linkMediaRef(url, "tiktok")) return none(url, status);
      // oEmbed gave no thumbnail: read the video page's og: tags. A page for a missing video carries a generic image
      // on a host that is not a cover host, so it yields no details and the link stays unknown.
      const tags = await readPageTags(url);
      const image = tags?.["image"] ?? null;
      if (!tags || !isAllowedCoverUrl(image)) return none(url);
      const pageTitle = [tags["description"], tags["title"]].find((value) => !isGenericTikTokTitle(value)) ?? null;
      return {
        url, author: tiktokHandle(url) ?? tiktokHandle(tags["url"] ?? "") ?? tiktokNameFromTitle(tags["title"]) ?? tiktokNameFromTitle(tags["description"]),
        title: short(pageTitle, 300), thumbnailUrl: image,
        isShort: false, status: "ok", source: "page",
      };
    }

    // Instagram: Meta's oEmbed needs an app token and returns no thumbnail, so only the page's og: tags are read.
    const tags = await readPageTags(storedUrl);
    const image = tags?.["image"] ?? null;
    if (!tags || !isAllowedCoverUrl(image)) return none(storedUrl);
    const split = splitInstagramTitle(tags["title"]);
    // The handle (@rhode) when the page names it; else the display name as Instagram shows it, never with an "@".
    return { url: storedUrl, author: instagramHandle(tags["url"]) ?? split.author, title: split.title, thumbnailUrl: image, isShort: false, status: "ok", source: "page" };
  } catch (error) {
    console.error("link details read failed", error instanceof Error ? error.message : error);
    return none(storedUrl);
  }
}

async function downloadCover(url: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!isAllowedCoverUrl(url)) return null;
  const res = await get(url);
  if (!res || !res.ok) return null;
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("image/")) return null;
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_COVER_BYTES) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) return null;
  return { bytes, contentType };
}

export type RefreshResult = { status: LinkStatus | null; hasCover: boolean; source: LinkDetails["source"]; skipped?: boolean };

/**
 * Re-reads one post's link and writes what it finds. `unknown` never wipes details read earlier; `removed` clears
 * the cover and deletes its file. A removed link is final and is not read again.
 */
export async function refreshPostLink(postId: string, options: { minAgeMs?: number } = {}): Promise<RefreshResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const read = await supabaseAdmin.from("product_posts")
    .select("id, link_url, link_platform, link_status, link_cover_path, link_checked_at").eq("id", postId).maybeSingle();
  const post = read.data;
  if (read.error || !post || !post.link_url || !post.link_platform) return { status: null, hasCover: false, source: null, skipped: true };
  const current = (post.link_status as LinkStatus | null) ?? "unknown";
  const checkedAt = post.link_checked_at ? Date.parse(post.link_checked_at) : 0;
  if (current === "removed" || (options.minAgeMs && checkedAt && Date.now() - checkedAt < options.minAgeMs)) {
    return { status: current, hasCover: !!post.link_cover_path, source: null, skipped: true };
  }

  const details = await fetchLinkDetails(post.link_url, post.link_platform as LinkPlatform);
  const now = new Date().toISOString();
  const path = coverPathFor(post.id);

  if (details.status === "removed") {
    await supabaseAdmin.storage.from(COVER_BUCKET).remove([path]);
    const { error } = await supabaseAdmin.from("product_posts")
      .update({ link_status: "removed", link_cover_path: null, link_checked_at: now }).eq("id", post.id);
    if (error) console.error("link status write failed", error.message);
    return { status: "removed", hasCover: false, source: null };
  }

  if (details.status === "unknown") {
    // Nothing could be read: keep whatever was stored before and only note the check.
    const { error } = await supabaseAdmin.from("product_posts").update({ link_checked_at: now }).eq("id", post.id);
    if (error) console.error("link check write failed", error.message);
    return { status: current, hasCover: !!post.link_cover_path, source: null };
  }

  let coverPath = post.link_cover_path;
  if (!coverPath && details.thumbnailUrl) {
    const cover = await downloadCover(details.thumbnailUrl);
    if (cover) {
      const upload = await supabaseAdmin.storage.from(COVER_BUCKET).upload(path, cover.bytes, { contentType: cover.contentType, upsert: true });
      if (upload.error) console.error("cover upload failed", upload.error.message);
      else coverPath = path;
    }
  }
  const { error } = await supabaseAdmin.from("product_posts").update({
    link_url: details.url,
    link_author: details.author,
    link_title: details.title,
    link_is_short: details.isShort,
    link_cover_path: coverPath,
    link_status: "ok",
    link_checked_at: now,
  }).eq("id", post.id);
  if (error) console.error("link details write failed", error.message);
  return { status: "ok", hasCover: !!coverPath, source: details.source };
}

/** The daily check: the links checked longest ago first, then covers whose post no longer exists. */
export async function checkPostLinks(limit: number): Promise<{ checked: number; ok: number; removed: number; unknown: number; orphanCoversDeleted: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const summary = { checked: 0, ok: 0, removed: 0, unknown: 0, orphanCoversDeleted: 0 };
  const queue = await supabaseAdmin.from("product_posts").select("id")
    .not("link_url", "is", null).or("link_status.is.null,link_status.neq.removed")
    .order("link_checked_at", { ascending: true, nullsFirst: true }).order("id").limit(limit);
  for (const row of queue.data ?? []) {
    const result = await refreshPostLink(row.id);
    summary.checked++;
    if (result.status === "ok") summary.ok++;
    else if (result.status === "removed") summary.removed++;
    else summary.unknown++;
  }
  // Deleting a post leaves its cover file behind; remove files whose post is gone.
  const files = await supabaseAdmin.storage.from(COVER_BUCKET).list("posts", { limit: 1000 });
  const ids = (files.data ?? []).map((file) => /^([0-9a-f-]{36})\.jpg$/.exec(file.name)?.[1]).filter((id): id is string => !!id);
  if (ids.length) {
    const alive = await supabaseAdmin.from("product_posts").select("id").in("id", ids).not("link_cover_path", "is", null);
    if (!alive.error) {
      const keep = new Set((alive.data ?? []).map((row) => row.id));
      const orphans = ids.filter((id) => !keep.has(id)).map(coverPathFor);
      if (orphans.length) {
        const removed = await supabaseAdmin.storage.from(COVER_BUCKET).remove(orphans);
        if (!removed.error) summary.orphanCoversDeleted = orphans.length;
      }
    }
  }
  return summary;
}
