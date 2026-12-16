import { describe, expect, it } from "vitest";
import { firstLookPhoto, relatedLookCandidates } from "@/lib/lookThumbnails";

describe("look thumbnail eligibility", () => {
  it("keeps no-photo looks and their real titles alongside photo looks", () => {
    const posts = [
      { id: "no-photo", title: "A look", photo_urls: [], created_at: "2026-12-16" },
      { id: "null-photo", title: null, photo_urls: null, created_at: null },
      { id: "photo", title: "Another look", photo_urls: ["https://example.com/photo.jpg"], created_at: "2026-12-15" },
    ];
    expect(relatedLookCandidates(posts)).toEqual([
      { id: "no-photo", title: "A look", photoUrl: null, createdAt: "2026-12-16" },
      { id: "null-photo", title: null, photoUrl: null, createdAt: "" },
      { id: "photo", title: "Another look", photoUrl: "https://example.com/photo.jpg", createdAt: "2026-12-15" },
    ]);
    expect(posts[0]?.photo_urls).toEqual([]);
  });
  it("treats a missing or blank first photo as no cover, without inventing one", () => {
    expect(firstLookPhoto(null)).toBeNull();
    expect(firstLookPhoto([])).toBeNull();
    expect(firstLookPhoto([" ", "second.jpg"])).toBeNull();
    expect(firstLookPhoto([" first.jpg "])).toBe("first.jpg");
  });
});
