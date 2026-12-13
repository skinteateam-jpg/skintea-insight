import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: () => {} }));

import { applyFireToggle, pinsAfterPhotoRemoved, replyParentId, threadComments, type LookComment } from "@/lib/lookSocial";

const c = (id: string, createdAt: string, parentId: string | null = null): LookComment => ({
  id, postId: "post", userId: "u", parentId, content: id, createdAt,
});

describe("Look Tea comments", () => {
  it("lists top-level comments newest first and replies under them oldest first", () => {
    const threads = threadComments([
      c("a", "2026-01-01"), c("b", "2026-01-03"),
      c("a2", "2026-01-05", "a"), c("a1", "2026-01-02", "a"),
    ]);
    expect(threads.map((t) => t.comment.id)).toEqual(["b", "a"]);
    expect(threads[1]?.replies.map((r) => r.id)).toEqual(["a1", "a2"]);
  });

  it("attaches a reply to a reply to the top-level comment", () => {
    expect(replyParentId({ id: "a1", parentId: "a" })).toBe("a");
    expect(replyParentId({ id: "a", parentId: null })).toBe("a");
    const threads = threadComments([c("a", "2026-01-01"), c("a1", "2026-01-02", "a"), c("deep", "2026-01-03", "a1")]);
    expect(threads).toHaveLength(1);
    expect(threads[0]?.replies.map((r) => r.id)).toEqual(["a1", "deep"]);
  });
});

describe("Look Tea fire", () => {
  it("adds one on fire, removes one on un-fire, and never goes below zero", () => {
    expect(applyFireToggle({ fires: 2, comments: 5 }, false)).toEqual({ fires: 3, comments: 5 });
    expect(applyFireToggle({ fires: 2, comments: 5 }, true)).toEqual({ fires: 1, comments: 5 });
    expect(applyFireToggle({ fires: 0, comments: 0 }, true).fires).toBe(0);
  });
});

describe("Look Tea number pins across photos", () => {
  it("clears pins on a removed photo and keeps later pins on their own photo", () => {
    const items = [
      { id: "1", pinX: 0.1, pinY: 0.1, pinPhoto: 0 },
      { id: "2", pinX: 0.2, pinY: 0.2, pinPhoto: 1 },
      { id: "3", pinX: 0.3, pinY: 0.3, pinPhoto: 2 },
      { id: "4", pinX: null, pinY: null, pinPhoto: 0 },
    ];
    expect(pinsAfterPhotoRemoved(items, 1)).toEqual([
      { id: "1", pinX: 0.1, pinY: 0.1, pinPhoto: 0 },
      { id: "2", pinX: null, pinY: null, pinPhoto: 0 },
      { id: "3", pinX: 0.3, pinY: 0.3, pinPhoto: 1 },
      { id: "4", pinX: null, pinY: null, pinPhoto: 0 },
    ]);
  });
});
