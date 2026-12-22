// Blocks (Chi, 2026-12-21). The blocker no longer sees the blocked person's posts, comments or answers; the database
// refuses the blocked person's comments and answers on the blocker's posts. The blocked person is never told.
// The list is the caller's own rows in public.blocks (RLS); it is cached for the page and shared by every hook.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

let cache: Set<string> | null = null;
let cacheFor: string | null = null;
let loadingFor: string | null = null;
const listeners = new Set<(s: Set<string>) => void>();
function publish(s: Set<string>) { cache = s; for (const l of listeners) l(s); }

async function load(userId: string) {
  if (loadingFor === userId) return;
  loadingFor = userId;
  const { data, error } = await (supabase as any).from("blocks").select("blocked_id").eq("blocker_id", userId);
  loadingFor = null;
  // A failed read counts as "nothing blocked" so grids still show; the database still enforces blocks on comments.
  cacheFor = userId;
  publish(error ? new Set() : new Set(((data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id)));
}

/** Ids the signed-in member has blocked (empty while loading or signed out). */
const EMPTY: Set<string> = new Set();

/** True once the viewer's block list is known (or there is no viewer), so a grid never draws a blocked tile first.
 *  Call it after useBlockedIds in the same component, which re-renders when the list arrives. */
export function blocksReadyFor(userId: string | null | undefined): boolean {
  if (userId === null) return true;
  if (userId === undefined) return false;
  return cacheFor === userId && cache !== null;
}
export function useBlockedIds(userId: string | null | undefined): Set<string> {
  const [s, setS] = useState<Set<string>>(cache ?? EMPTY);
  useEffect(() => { listeners.add(setS); return () => { listeners.delete(setS); }; }, []);
  useEffect(() => {
    if (userId === undefined) return; // session still loading: keep whatever is known
    if (!userId) { setS(EMPTY); return; }
    if (cache && cacheFor === userId) { setS(cache); return; }
    cache = null; setS(EMPTY); void load(userId);
  }, [userId]);
  return userId === null ? EMPTY : s;
}

export async function blockUser(me: string, them: string): Promise<string | null> {
  const { error } = await (supabase as any).from("blocks").insert({ blocker_id: me, blocked_id: them });
  if (error && error.code !== "23505") return error.message;
  publish(new Set([...(cache ?? []), them]));
  return null;
}

export async function unblockUser(me: string, them: string): Promise<string | null> {
  const { error } = await (supabase as any).from("blocks").delete().eq("blocker_id", me).eq("blocked_id", them);
  if (error) return error.message;
  const next = new Set(cache ?? []); next.delete(them); publish(next);
  return null;
}

/** The database's refusal when a blocked person comments, in words for the form. */
export function isBlockedError(e: { message?: string } | null | undefined): boolean {
  return !!e?.message && /\bblocked\b/.test(e.message);
}
