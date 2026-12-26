// Follows (Chi, 2026-12-21, migration `follows`). Members follow members (user_follows) and clinics (clinic_follows).
// Who follows a clinic is private: a member reads only their own rows (RLS) and everyone else, the clinic included,
// sees a total from clinic_follower_count. Totals for members come from follow_counts. A total that has not loaded is
// null and is never shown as 0. A follower total never feeds a ranking or a Recommend %.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export type FollowPerson = { user_id: string; username: string | null; avatar_url: string | null; i_follow: boolean };
export type FollowCounts = { followers: number; following: number };

/** "1 follower", "12 followers". */
export function countLabel(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** Below this a clinic page shows words, not a number (Chi, 2026-12-26). */
export const CLINIC_FOLLOWERS_MIN = 10;

/** The follower line on a clinic page: "New on Skintea" under the minimum, then "12 followers". null = not loaded, show nothing. */
export function clinicFollowersLine(n: number | null): { count: number | null; text: string } | null {
  if (n === null) return null;
  return n < CLINIC_FOLLOWERS_MIN ? { count: null, text: "New on Skintea" } : { count: n, text: "followers" };
}

/** The line under a followed clinic: real news from the last 7 days, otherwise where it is. Tea first, then its posts. */
export function clinicNewsLine(newTea: number, newPosts: number, neighborhood: string | null): string {
  if (newTea > 0) return `${newTea} new tea this week`;
  if (newPosts > 0) return `${newPosts} new ${newPosts === 1 ? "post" : "posts"} this week`;
  return neighborhood ?? "";
}

/** The database's refusal, in words for the page. Never says who blocked whom. */
export function followErrorText(e: { message?: string } | null | undefined): string {
  return e?.message && /\bblocked\b/.test(e.message) ? "You can't follow this account." : "Couldn't update. Try again.";
}

export async function fetchFollowCounts(userId: string): Promise<FollowCounts | null> {
  const { data, error } = await db.rpc("follow_counts", { p_user: userId });
  const row = Array.isArray(data) ? data[0] : data;
  return error || !row ? null : { followers: Number(row.followers), following: Number(row.following) };
}

export async function fetchClinicFollowerCount(clinicId: string): Promise<number | null> {
  const { data, error } = await db.rpc("clinic_follower_count", { p_clinic: clinicId });
  return error || data == null ? null : Number(data);
}

export async function fetchIsFollowing(me: string, them: string): Promise<boolean | null> {
  const { data, error } = await db.from("user_follows").select("followed_id").eq("follower_id", me).eq("followed_id", them).maybeSingle();
  return error ? null : !!data;
}

export async function setFollowUser(me: string, them: string, on: boolean): Promise<string | null> {
  const { error } = on
    ? await db.from("user_follows").insert({ follower_id: me, followed_id: them })
    : await db.from("user_follows").delete().eq("follower_id", me).eq("followed_id", them);
  return error && error.code !== "23505" ? followErrorText(error) : null;
}

// The member's own followed clinics, cached per account and shared by the clinic list, clinic page and profile.
let cache: Set<string> | null = null;
let cacheFor: string | null = null;
let loadingFor: string | null = null;
const listeners = new Set<(s: Set<string> | null) => void>();
function publish(s: Set<string> | null) { cache = s; for (const l of listeners) l(s); }

async function load(userId: string) {
  if (loadingFor === userId) return;
  loadingFor = userId;
  const { data, error } = await db.from("clinic_follows").select("clinic_id").eq("user_id", userId);
  // A newer account's load may have started meanwhile: its answer wins.
  if (loadingFor !== userId) return;
  loadingFor = null;
  if (!error) { cacheFor = userId; publish(new Set(((data ?? []) as { clinic_id: string }[]).map((r) => r.clinic_id))); }
}

/** Ids of the clinics the signed-in member follows; null while loading, after a failed read, or signed out. */
export function useClinicFollows(userId: string | null | undefined): Set<string> | null {
  const [s, setS] = useState<Set<string> | null>(cache);
  useEffect(() => { listeners.add(setS); return () => { listeners.delete(setS); }; }, []);
  useEffect(() => {
    if (!userId) { setS(null); return; }
    if (!cache || cacheFor !== userId) { publish(null); void load(userId); } else setS(cache);
  }, [userId]);
  return userId && cacheFor === userId ? s : null;
}

export async function setFollowClinic(me: string, clinicId: string, on: boolean): Promise<string | null> {
  const { error } = on
    ? await db.from("clinic_follows").insert({ user_id: me, clinic_id: clinicId })
    : await db.from("clinic_follows").delete().eq("user_id", me).eq("clinic_id", clinicId);
  if (error && error.code !== "23505") return followErrorText(error);
  if (cacheFor === me && cache) {
    const next = new Set(cache);
    if (on) next.add(clinicId); else next.delete(clinicId);
    publish(next);
  }
  return null;
}
