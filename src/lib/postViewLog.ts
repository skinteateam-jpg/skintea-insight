// Records what a signed-in member did with a Tea post, for their own feed order (post_view_events, 2026-12-26).
// Only the member and admins can read these rows; admin accounts are refused by the database, so testing never shapes anyone's feed.
// Kept apart from the pure teaFeed.ts so its rules stay testable.
import { supabase } from "@/integrations/supabase/client";

export type PostAction = "open" | "view5s" | "fire" | "comment" | "save" | "product_tap" | "tried";

// One "open" and one "view5s" per post per page load is enough; the rest are counted each time they happen.
const once = new Set<string>();

/** Records one action; never throws, never waits, and never blocks what the member is doing. Signed out: nothing is recorded. */
export function logPostAction(userId: string | null | undefined, postId: string | null | undefined, action: PostAction): void {
  if (!userId || !postId) return;
  if (action === "open" || action === "view5s") {
    const key = `${action}:${postId}`;
    if (once.has(key)) return;
    once.add(key);
  }
  try {
    void (supabase as any).from("post_view_events").insert({ post_id: postId, action }).then(
      () => {},
      () => {},
    );
  } catch {
    /* recording must never break the page */
  }
}
