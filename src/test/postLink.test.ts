import { describe, expect, it } from "vitest";
import { linkProblem, parsePostLink, LINK_OTHER_X_THREADS, LINK_UNSUPPORTED } from "@/lib/postLink";

const ok = (url: string, platform: string) => ({ status: "ok", url, platform });

describe("post link", () => {
  it("treats a blank field as no link", () => {
    expect(parsePostLink("")).toEqual({ status: "empty" });
    expect(parsePostLink("   ")).toEqual({ status: "empty" });
    expect(linkProblem(parsePostLink(""), null)).toBeNull();
  });

  it.each([
    ["https://www.instagram.com/reel/Cabc123/?igsh=xyz&utm_source=ig_web", "https://www.instagram.com/reel/Cabc123", "instagram"],
    ["instagram.com/p/Cabc123/", "https://instagram.com/p/Cabc123", "instagram"],
    ["https://www.tiktok.com/@someone/video/7300000000000000000?is_from_webapp=1&sender_device=pc", "https://www.tiktok.com/@someone/video/7300000000000000000", "tiktok"],
    ["https://vm.tiktok.com/ZMabcdef/", "https://vm.tiktok.com/ZMabcdef", "tiktok"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=tracking&t=42", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ", "youtube"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", "https://youtu.be/dQw4w9WgXcQ", "youtube"],
    ["https://youtube.com/shorts/abc123?feature=share", "https://youtube.com/shorts/abc123", "youtube"],
    ["http://x.com/someone/status/123?s=20#top", "https://x.com/someone/status/123", "x"],
    ["https://twitter.com/someone/status/123?ref_src=twsrc", "https://twitter.com/someone/status/123", "x"],
    ["https://www.threads.net/@someone/post/Cabc?xmt=1", "https://www.threads.net/@someone/post/Cabc", "threads"],
    ["https://www.threads.com/@someone/post/Cabc", "https://www.threads.com/@someone/post/Cabc", "threads"],
    ["HTTPS://WWW.Instagram.com/p/Cabc123", "https://www.instagram.com/p/Cabc123", "instagram"],
  ])("accepts and cleans %s", (input, url, platform) => {
    expect(parsePostLink(input)).toEqual(ok(url, platform));
  });

  it.each([
    "https://example.com/post/1",
    "https://instagram.com.evil.com/p/abc",
    "https://notx.com/someone/status/1",
    "https://evilinstagram.com/p/abc",
    "https://facebook.com/someone/posts/1",
    "https://instagram.com",
    "https://www.youtube.com/",
    "javascript:alert(1)",
    "ftp://instagram.com/p/abc",
    "https://user:pw@instagram.com/p/abc",
    "just some words",
    "nope",
  ])("rejects %s", (input) => {
    const link = parsePostLink(input);
    expect(link).toEqual({ status: "unsupported" });
    expect(linkProblem(link, "mine")).toBe(LINK_UNSUPPORTED);
  });

  it("needs the one-tap owner answer before posting", () => {
    const link = parsePostLink("https://www.tiktok.com/@someone/video/1");
    expect(linkProblem(link, null)).not.toBeNull();
    expect(linkProblem(link, "mine")).toBeNull();
    expect(linkProblem(link, "other")).toBeNull();
  });

  it("allows only your own X or Threads posts", () => {
    for (const input of ["https://x.com/a/status/1", "https://twitter.com/a/status/1", "https://threads.net/@a/post/1", "https://threads.com/@a/post/1"]) {
      const link = parsePostLink(input);
      expect(linkProblem(link, "other")).toBe(LINK_OTHER_X_THREADS);
      expect(linkProblem(link, "mine")).toBeNull();
    }
    expect(LINK_OTHER_X_THREADS).toBe("You can only post your own X or Threads posts.");
    expect(LINK_UNSUPPORTED).toBe("This link isn't supported yet");
  });
});
