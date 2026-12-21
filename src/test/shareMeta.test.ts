import { describe, expect, it } from "vitest";
import { shareMeta, shareTitle } from "@/lib/shareMeta";

describe("share previews", () => {
  it("titles the page and falls back to Skintea", () => {
    expect(shareTitle("Sabrina Carpenter · Coachella 2024")).toBe("Sabrina Carpenter · Coachella 2024 · Skintea");
    expect(shareTitle("  ")).toBe("Skintea");
  });
  it("adds the picture only when it is an absolute https URL", () => {
    const withImage = shareMeta({ title: "Look", image: "https://x.supabase.co/storage/v1/object/public/a.jpg" });
    expect(withImage).toContainEqual({ property: "og:image", content: "https://x.supabase.co/storage/v1/object/public/a.jpg" });
    expect(withImage).toContainEqual({ name: "twitter:card", content: "summary_large_image" });
    const none = shareMeta({ title: "Look", image: "/relative.jpg" });
    expect(none.some((tag) => tag.property === "og:image")).toBe(false);
    expect(none).toContainEqual({ name: "twitter:card", content: "summary" });
  });
  it("keeps descriptions short and whole", () => {
    const meta = shareMeta({ title: "T", description: "a".repeat(200) + "😀" });
    const description = meta.find((tag) => tag.name === "description")!.content!;
    expect(Array.from(description)).toHaveLength(160);
  });
});
