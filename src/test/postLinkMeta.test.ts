import { describe, expect, it } from "vitest";
import { isAllowedCoverUrl, isTikTokUrl, parseOgTags, splitInstagramTitle, tiktokHandle } from "@/lib/postLinkMeta.server";

describe("link details read on the server", () => {
  it.each([
    "https://p19-common-sign.tiktokcdn-eu.com/tos/cover.jpeg?x=1",
    "https://p16-sign.tiktokcdn-us.com/obj/cover.jpeg",
    "https://p16.tiktokcdn.com/obj/cover.jpeg",
    "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    "https://scontent-fra5-1.cdninstagram.com/v/t51/cover.jpg",
    "https://scontent.xx.fbcdn.net/v/cover.jpg",
  ])("downloads a cover from %s", (url) => {
    expect(isAllowedCoverUrl(url)).toBe(true);
  });

  it.each([
    "http://i.ytimg.com/vi/x/hqdefault.jpg",
    "https://i.ytimg.com.evil.com/vi/x/hqdefault.jpg",
    "https://eviltiktokcdn.com/cover.jpg",
    "https://ytimg.com/vi/x/hqdefault.jpg",
    "https://lf16-tiktok-common.ibytedtos.com/obj/generic.png",
    "https://user:pw@i.ytimg.com/vi/x/hqdefault.jpg",
    "https://i.ytimg.com:8443/vi/x/hqdefault.jpg",
    "https://example.com/cover.jpg",
    "not a url",
    null,
  ])("refuses a cover from %s", (url) => {
    expect(isAllowedCoverUrl(url)).toBe(false);
  });

  it("lets a short link redirect only within TikTok", () => {
    expect(isTikTokUrl("https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(isTikTokUrl("https://vm.tiktok.com/ZMabc")).toBe(true);
    expect(isTikTokUrl("https://tiktok.com.evil.com/@a/video/1")).toBe(false);
    expect(isTikTokUrl("https://eviltiktok.com/@a/video/1")).toBe(false);
    expect(isTikTokUrl("http://www.tiktok.com/@a/video/1")).toBe(false);
    expect(isTikTokUrl("https://example.com/")).toBe(false);
  });

  it("reads and decodes og: tags", () => {
    const html = `<head><meta property="og:title" content="Google on Instagram: &quot;Hello &amp; welcome&quot;"/>
      <meta content="ignored" name="description"><meta property="og:image" content="https://scontent.cdninstagram.com/a.jpg?x=1&amp;y=2" />
      <meta property="og:title" content="second is ignored"></head>`;
    expect(parseOgTags(html)).toEqual({ title: 'Google on Instagram: "Hello & welcome"', image: "https://scontent.cdninstagram.com/a.jpg?x=1&y=2" });
    expect(parseOgTags("<html></html>")).toEqual({});
  });

  it("splits Instagram's title into the author and the caption", () => {
    expect(splitInstagramTitle('Google on Instagram: "Hello & welcome"')).toEqual({ author: "Google", title: "Hello & welcome" });
    expect(splitInstagramTitle("Google on Instagram")).toEqual({ author: "Google", title: null });
    expect(splitInstagramTitle("Something else")).toEqual({ author: null, title: "Something else" });
    expect(splitInstagramTitle(null)).toEqual({ author: null, title: null });
  });

  it("takes a TikTok author from the link itself", () => {
    expect(tiktokHandle("https://www.tiktok.com/@some.one_1/video/7300000000000000000")).toBe("@some.one_1");
    expect(tiktokHandle("https://vm.tiktok.com/ZMabc")).toBeNull();
    expect(tiktokHandle("nope")).toBeNull();
  });
});

describe("link reading details (2026-12-20)", () => {
  it("reads an Instagram handle from the page address and spots TikTok's generic titles", async () => {
    const { instagramHandle, isGenericTikTokTitle } = await import("@/lib/postLinkMeta.server");
    expect(instagramHandle("https://www.instagram.com/rhode/reel/ABC123/")).toBe("@rhode");
    expect(instagramHandle("https://www.instagram.com/reel/ABC123/")).toBeNull();
    expect(instagramHandle("not a url")).toBeNull();
    expect(isGenericTikTokTitle("Watch the full video now! TikTok · Selcan Gürel")).toBe(true);
    expect(isGenericTikTokTitle("My 5 minute glow routine")).toBe(false);
  });
});

describe("short TikTok links (2026-12-20)", () => {
  it("takes the display name from TikTok's generic title", async () => {
    const { tiktokNameFromTitle } = await import("@/lib/postLinkMeta.server");
    expect(tiktokNameFromTitle("Watch the full video now! TikTok · Selcan Gürel")).toBe("Selcan Gürel");
    expect(tiktokNameFromTitle("My routine")).toBeNull();
  });
  it("finds a TikTok page by its video number", async () => {
    const { sourceUrlMatch } = await import("@/lib/postPages");
    expect(sourceUrlMatch("https://www.tiktok.com/@/video/7463943964803108119")).toEqual({ op: "like", value: "%tiktok.com/%/video/7463943964803108119" });
    expect(sourceUrlMatch("https://www.tiktok.com/@victorialyn/video/7269442534751898926")).toEqual({ op: "like", value: "%tiktok.com/%/video/7269442534751898926" });
    expect(sourceUrlMatch("https://www.instagram.com/reel/ABC/")).toEqual({ op: "eq", value: "https://www.instagram.com/reel/ABC/" });
  });
});
