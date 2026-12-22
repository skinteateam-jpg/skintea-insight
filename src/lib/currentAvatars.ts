// Post cards show the author's CURRENT profile photo (Settings > Profile photo, 2026-12-21), not the copy stored on
// the post (product_posts.avatar_url is a snapshot taken at post time, and old photo files are removed when a member
// changes or removes their photo). Only posts that show a username get a photo: an unnamed post never does.
// Lookups are batched: every card asking in the same tick shares one profiles query; results are cached per page.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const cache = new Map<string, string | null>();
const waiting = new Map<string, Set<() => void>>();
let pending = new Set<string>();
const inflight = new Set<string>();
let scheduled = false;

function flush() {
  scheduled = false;
  const ids = [...pending];
  pending = new Set();
  if (ids.length === 0) return;
  for (const id of ids) inflight.add(id);
  void supabase.from("profiles").select("user_id, avatar_url").in("user_id", ids).then(({ data, error }) => {
    const found = new Map(((data ?? []) as { user_id: string; avatar_url: string | null }[]).map((r) => [r.user_id, r.avatar_url]));
    for (const id of ids) {
      // On a failed read keep no answer, so the card falls back to its own placeholder and nothing broken shows.
      cache.set(id, error ? null : (found.get(id) ?? null));
      inflight.delete(id);
      for (const done of waiting.get(id) ?? []) done();
      waiting.delete(id);
    }
  });
}

function request(id: string, done: () => void) {
  const set = waiting.get(id) ?? new Set();
  set.add(done);
  waiting.set(id, set);
  if (inflight.has(id)) return;
  pending.add(id);
  if (!scheduled) { scheduled = true; queueMicrotask(flush); }
}

/** The author's current photo URL, or null (no photo, still loading, unnamed post or no author). */
export function useCurrentAvatar(userId: string | null | undefined, showsName: boolean): string | null {
  const key = showsName && userId ? userId : null;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!key || cache.has(key)) return;
    let alive = true;
    request(key, () => { if (alive) bump((n) => n + 1); });
    return () => { alive = false; };
  }, [key]);
  if (!key) return null;
  return cache.get(key) ?? null;
}

/** After the signed-in member changes their own photo, update the cache so their cards show it at once. */
export function setCachedAvatar(userId: string, url: string | null) {
  cache.set(userId, url);
}
