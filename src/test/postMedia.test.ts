import { describe, expect, it } from "vitest";
import { coverPathFor, coverUrl, gridThumbnail, linkStatusFromCheck, pickPlayingVideo, postMediaLayout, REMOVED_NOTE, type PostLinkInput } from "@/lib/postMedia";
import { lookThumbnail } from "@/lib/lookThumbnails";

const COVER = "https://cdn.test/storage/v1/object/public/social-thumbnails/posts/p1.jpg";
const link = (over: Partial<PostLinkInput> = {}): PostLinkInput => ({
  url: "https://www.tiktok.com/@someone/video/7300000000000000000", platform: "tiktok", owner: "mine", status: "ok",
  coverUrl: COVER, author: "@someone", title: "Original caption", ...over,
});
const types = (layout: ReturnType<typeof postMediaLayout>) => layout.slides.map((slide) => slide.type);

describe("post media layout", () => {
  it("shows own photos, or the text tile, when there is no link", () => {
    expect(types(postMediaLayout({ photos: ["a.jpg", "b.jpg"], link: null }))).toEqual(["photo", "photo"]);
    const none = postMediaLayout({ photos: [], link: null });
    expect(types(none)).toEqual(["tile"]);
    expect(none).toMatchObject({ quote: null, source: null, note: null, productsHeading: null });
  });

  it("own link only: the cover is the main media with a player, plus a way to open the original", () => {
    const layout = postMediaLayout({ photos: [], link: link() });
    expect(types(layout)).toEqual(["video"]);
    const slide = layout.slides[0];
    expect(slide?.type === "video" && slide.video).toMatchObject({ platform: "tiktok", coverUrl: COVER, mode: "autoplay" });
    expect(slide?.type === "video" && slide.video.embedUrl).toContain("https://www.tiktok.com/player/v1/7300000000000000000?autoplay=1&muted=1");
    expect(layout.source).toEqual({ label: "Open on TikTok ›", url: link().url });
    expect(layout.quote).toBeNull();
  });

  it("own photos + own link: photos first, the video is the last slide", () => {
    expect(types(postMediaLayout({ photos: ["a.jpg", "b.jpg"], link: link() }))).toEqual(["photo", "photo", "video"]);
  });

  it("autoplays only TikTok and YouTube Shorts; long YouTube videos and Instagram wait for a tap", () => {
    const mode = (over: Partial<PostLinkInput>) => {
      const slide = postMediaLayout({ photos: [], link: link(over) }).slides.at(-1);
      return slide?.type === "video" ? [slide.video.mode, slide.video.embedUrl] : null;
    };
    expect(mode({})?.[0]).toBe("autoplay");
    const shorts = mode({ platform: "youtube", url: "https://youtube.com/shorts/abc_DEF-123" });
    expect(shorts?.[0]).toBe("autoplay");
    expect(shorts?.[1]).toContain("https://www.youtube.com/embed/abc_DEF-123?autoplay=1&mute=1");
    const long = mode({ platform: "youtube", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    expect(long?.[0]).toBe("tap");
    expect(long?.[1]).not.toContain("mute=1");
    expect(mode({ platform: "instagram", url: "https://www.instagram.com/reel/Cabc123" })).toEqual(["tap", "https://www.instagram.com/reel/Cabc123/embed"]);
  });

  it("Instagram without a stored cover shows Instagram's own embed", () => {
    const slide = postMediaLayout({ photos: [], link: link({ platform: "instagram", url: "https://www.instagram.com/p/Cabc123", coverUrl: null }) }).slides[0];
    expect(slide?.type === "video" && slide.video).toMatchObject({ mode: "inline", coverUrl: null, embedUrl: "https://www.instagram.com/p/Cabc123/embed" });
  });

  it.each([["x", "https://x.com/me/status/1", "from X ›"], ["threads", "https://www.threads.net/@me/post/Cabc", "from Threads ›"]])(
    "own %s link: never an embed, the text tile or own photos plus a small link", (platform, url, label) => {
      const noPhotos = postMediaLayout({ photos: [], link: link({ platform, url, coverUrl: null }) });
      expect(types(noPhotos)).toEqual(["tile"]);
      expect(noPhotos.source).toEqual({ label, url });
      expect(types(postMediaLayout({ photos: ["a.jpg"], link: link({ platform, url }) }))).toEqual(["photo"]);
    });

  it("someone else's link: a quote box under the poster's words, with the In this video heading", () => {
    const layout = postMediaLayout({ photos: [], link: link({ owner: "other" }) });
    expect(layout.slides).toEqual([]);
    expect(layout.quote).toMatchObject({ byline: "@someone · TikTok", title: "Original caption" });
    expect(layout.quote?.video).toMatchObject({ coverUrl: COVER, mode: "autoplay" });
    expect(layout.productsHeading).toBe("In this video");
    expect(layout.source?.label).toBe("Open on TikTok ›");
    expect(layout.note).toBeNull();
  });

  it("someone else's link: falls back to the platform name without an author, and says post for an Instagram photo post", () => {
    const layout = postMediaLayout({ photos: [], link: link({ owner: "other", platform: "instagram", url: "https://www.instagram.com/p/Cabc123", author: null, title: null }) });
    expect(layout.quote).toMatchObject({ byline: "Instagram", title: null });
    expect(layout.productsHeading).toBe("In this post");
    expect(postMediaLayout({ photos: [], link: link({ owner: "other", platform: "instagram", url: "https://www.instagram.com/reel/Cabc123" }) }).productsHeading).toBe("In this video");
  });

  it("an unresolved short link has no player: own media stays and the original can still be opened", () => {
    const own = postMediaLayout({ photos: [], link: link({ url: "https://vm.tiktok.com/ZMabcdef", coverUrl: null }) });
    expect(types(own)).toEqual(["tile"]);
    expect(own.source?.label).toBe("Open on TikTok ›");
    expect(postMediaLayout({ photos: [], link: link({ url: "https://vm.tiktok.com/ZMabcdef", coverUrl: null, owner: "other" }) }).quote?.video).toBeNull();
  });

  it("an unknown status is never treated as removed", () => {
    expect(types(postMediaLayout({ photos: [], link: link({ status: "unknown" }) }))).toEqual(["video"]);
    expect(types(postMediaLayout({ photos: [], link: link({ status: null }) }))).toEqual(["video"]);
  });

  it("ignores a link that is not https or not a known platform", () => {
    expect(types(postMediaLayout({ photos: [], link: link({ url: "javascript:alert(1)" }) }))).toEqual(["tile"]);
    expect(postMediaLayout({ photos: [], link: link({ platform: "facebook" }) }).source).toBeNull();
  });
});

describe("removed or private originals", () => {
  it("own post: own photos if any, else the text tile; no cover, player or link", () => {
    const withPhotos = postMediaLayout({ photos: ["a.jpg"], link: link({ status: "removed" }) });
    expect(types(withPhotos)).toEqual(["photo"]);
    const without = postMediaLayout({ photos: [], link: link({ status: "removed" }) });
    expect(types(without)).toEqual(["tile"]);
    for (const layout of [withPhotos, without]) expect(layout).toMatchObject({ quote: null, source: null, note: null, productsHeading: null });
  });

  it("someone else's: the text tile with Original post was removed, and no quote box", () => {
    const layout = postMediaLayout({ photos: [], link: link({ owner: "other", status: "removed" }) });
    expect(types(layout)).toEqual(["tile"]);
    expect(layout).toMatchObject({ quote: null, source: null, note: "Original post was removed" });
    expect(REMOVED_NOTE).toBe("Original post was removed");
  });

  it("never gives a cover address for a removed original, in the card or in grids", () => {
    expect(coverUrl("https://cdn.test", "posts/p1.jpg", "removed")).toBeNull();
    expect(coverUrl("https://cdn.test/", "posts/p1.jpg", "ok")).toBe(COVER);
    expect(coverUrl("https://cdn.test", null, "ok")).toBeNull();
    expect(coverUrl(null, "posts/p1.jpg", "ok")).toBeNull();
    expect(lookThumbnail({ photo_urls: [], link_cover_path: "posts/p1.jpg", link_status: "removed" }, "https://cdn.test")).toBeNull();
    expect(coverPathFor("p1")).toBe("posts/p1.jpg");
  });

  it.each([
    ["tiktok", 404, false, "removed"], ["tiktok", 401, false, "removed"], ["tiktok", 403, true, "removed"],
    ["youtube", 404, false, "removed"], ["youtube", 400, false, "removed"], ["youtube", 401, false, "removed"],
    ["tiktok", 400, false, "unknown"], ["instagram", 400, false, "unknown"],
    ["youtube", 200, true, "ok"], ["tiktok", 200, true, "ok"], ["instagram", null, true, "ok"],
    ["tiktok", 200, false, "unknown"], ["youtube", 500, false, "unknown"], ["youtube", 429, false, "unknown"],
    ["tiktok", null, false, "unknown"], ["instagram", null, false, "unknown"],
  ] as const)("%s answering %s with details=%s is %s", (platform, httpStatus, hasDetails, status) => {
    expect(linkStatusFromCheck({ platform, httpStatus, hasDetails })).toBe(status);
  });
});

describe("grids and playback", () => {
  it("grid thumbnail: own photo first, else the cover, else nothing (the text tile)", () => {
    expect(gridThumbnail(["a.jpg"], COVER)).toBe("a.jpg");
    expect(gridThumbnail([], COVER)).toBe(COVER);
    expect(gridThumbnail(null, null)).toBeNull();
    expect(lookThumbnail({ photo_urls: [], link_cover_path: "posts/p1.jpg", link_status: "ok" }, "https://cdn.test")).toBe(COVER);
    expect(lookThumbnail({ photo_urls: ["a.jpg"], link_cover_path: "posts/p1.jpg", link_status: "ok" }, "https://cdn.test")).toBe("a.jpg");
  });

  it("plays one video at a time: the most visible one at 60% or more, none with reduced motion", () => {
    expect(pickPlayingVideo([{ id: "a", ratio: 0.7 }, { id: "b", ratio: 0.9 }], false)).toBe("b");
    expect(pickPlayingVideo([{ id: "a", ratio: 0.59 }], false)).toBeNull();
    expect(pickPlayingVideo([{ id: "a", ratio: 0.6 }], false)).toBe("a");
    expect(pickPlayingVideo([], false)).toBeNull();
    expect(pickPlayingVideo([{ id: "a", ratio: 1 }], true)).toBeNull();
  });
});
