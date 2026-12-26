// Fire, comments, share and photo pins for Look Tea posts (2026-12-13).
// Fire rows are readable only by the member who made them; totals come from look_post_counts, which returns
// counts per post and never who fired. A count that has not loaded is null, and null is never shown as 0.
import * as React from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { logPostAction } from "@/lib/postViewLog";

export type LookCounts = { fires: number; comments: number };

export type LookComment = {
  id: string;
  postId: string;
  userId: string;
  parentId: string | null;
  content: string;
  createdAt: string;
  /** Stage 5: an answer on a question post may carry one catalog product and a rating. */
  productId?: string | null;
  verdict?: string | null;
};

export type LookCommentThread = { comment: LookComment; replies: LookComment[] };

/** Top-level comments newest first; replies under their top-level comment, oldest first. Pure. */
export function threadComments(rows: LookComment[]): LookCommentThread[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const topOf = (row: LookComment): string | null => {
    let current = row;
    for (let depth = 0; depth < 20 && current.parentId; depth++) {
      const parent = byId.get(current.parentId);
      if (!parent) return null;
      current = parent;
    }
    return current.parentId ? null : current.id;
  };
  const threads = new Map<string, LookCommentThread>();
  for (const row of rows) if (!row.parentId) threads.set(row.id, { comment: row, replies: [] });
  for (const row of rows) {
    if (!row.parentId) continue;
    const top = topOf(row);
    // A reply whose top-level comment is not in the list has nowhere honest to sit, so it is left out.
    if (top) threads.get(top)?.replies.push(row);
  }
  const list = [...threads.values()];
  list.sort((a, b) => b.comment.createdAt.localeCompare(a.comment.createdAt) || b.comment.id.localeCompare(a.comment.id));
  for (const thread of list) {
    thread.replies.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }
  return list;
}

/** One level of replies: answering a reply attaches to that reply's top-level comment. Pure. */
export function replyParentId(target: Pick<LookComment, "id" | "parentId">): string {
  return target.parentId ?? target.id;
}

/** The counts after a tap on Fire. Pure. */
export function applyFireToggle(counts: LookCounts, wasFired: boolean): LookCounts {
  return { ...counts, fires: Math.max(0, counts.fires + (wasFired ? -1 : 1)) };
}

/**
 * Number pins after a photo is removed from the composer: pins on that photo are cleared, pins on later photos
 * move one place down so each stays on its own photo. Pure.
 */
export function pinsAfterPhotoRemoved<T extends { pinX: number | null; pinY: number | null; pinPhoto: number }>(
  items: T[], removedIndex: number,
): T[] {
  return items.map((item) => {
    if (item.pinX === null || item.pinY === null) return { ...item, pinPhoto: 0 };
    if (item.pinPhoto === removedIndex) return { ...item, pinX: null, pinY: null, pinPhoto: 0 };
    if (item.pinPhoto > removedIndex) return { ...item, pinPhoto: item.pinPhoto - 1 };
    return item;
  });
}

/** Fire and comment totals plus the reader's own fires for the posts on screen. */
export function useLookSocial(postIds: string[], userId: string | null) {
  const [counts, setCounts] = React.useState<Map<string, LookCounts>>(new Map());
  const [fired, setFired] = React.useState<Set<string>>(new Set());
  const busy = React.useRef(new Set<string>());
  const key = [...new Set(postIds.filter(Boolean))].sort().join(",");

  React.useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    if (!ids.length) { setCounts(new Map()); setFired(new Set()); return; }
    void (async () => {
      const { data, error } = await supabase.rpc("look_post_counts", { p_post_ids: ids });
      if (cancelled) return;
      if (error) { console.error("look_post_counts failed", error); setCounts(new Map()); return; }
      setCounts(new Map((data ?? []).map((row) => [row.post_id, { fires: row.fire_count, comments: row.comment_count }])));
    })();
    if (!userId) { setFired(new Set()); return () => { cancelled = true; }; }
    void (async () => {
      const { data, error } = await supabase.from("product_post_fires").select("post_id").eq("user_id", userId).in("post_id", ids);
      if (cancelled) return;
      if (error) { console.error("own fires read failed", error); return; }
      setFired(new Set((data ?? []).map((row) => row.post_id)));
    })();
    return () => { cancelled = true; };
  }, [key, userId]);

  /** Optimistic; rolled back when the write fails. The caller sends a signed-out reader to /login first. */
  const toggleFire = React.useCallback(async (postId: string) => {
    if (!userId || busy.current.has(postId)) return;
    busy.current.add(postId);
    const wasFired = fired.has(postId);
    const flip = (toFired: boolean, from: boolean) => {
      setFired((prev) => { const next = new Set(prev); if (toFired) next.add(postId); else next.delete(postId); return next; });
      setCounts((prev) => {
        const current = prev.get(postId);
        if (!current) return prev;
        return new Map(prev).set(postId, applyFireToggle(current, from));
      });
    };
    flip(!wasFired, wasFired);
    const { error } = wasFired
      ? await supabase.from("product_post_fires").delete().eq("post_id", postId).eq("user_id", userId)
      : await supabase.from("product_post_fires").insert({ post_id: postId, user_id: userId });
    // 23505: the fire is already recorded, which is the state the tap asked for.
    if (error && !(error.code === "23505" && !wasFired)) {
      console.error("fire toggle failed", error);
      flip(wasFired, !wasFired);
      toast("Couldn't update. Try again.");
    } else if (!wasFired && !error) {
      logPostAction(userId, postId, "fire");
    }
    busy.current.delete(postId);
  }, [userId, fired]);

  const setCommentCount = React.useCallback((postId: string, comments: number) => {
    setCounts((prev) => {
      const current = prev.get(postId);
      if (!current || current.comments === comments) return prev;
      return new Map(prev).set(postId, { ...current, comments });
    });
  }, []);

  return { counts, fired, toggleFire, setCommentCount };
}

/** The device's share sheet when there is one; otherwise the link is copied and a toast says so. */
export async function shareOrCopy(path: string, title: string | null) {
  const url = `${window.location.origin}${path}`;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(title ? { title, url } : { url });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch {
    toast("Couldn't copy the link.");
  }
}

export const shareLook = (postId: string, title: string | null) => shareOrCopy(`/tea-products/${postId}`, title);
