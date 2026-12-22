// Founding Members (Chi, 2026-12-03 and 2026-12-21): reading, saving and fires are open to everyone; posting needs an
// invite. Each member holds up to 3 single-use codes; admins make more in the admin page. Codes are redeemed only by
// the redeem_invite RPC. A code from a /join link opened while signed out waits in this browser until sign-in.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const PENDING_KEY = "skintea.pendingInvite";
/** Invite links always point at the live site, even when made from the preview. */
export const SITE_URL = "https://getskintea.com";

export function savePendingInvite(code: string) {
  try { localStorage.setItem(PENDING_KEY, code); } catch { /* storage unavailable: the link can be opened again */ }
}
function takePendingInvite(): string | null {
  try { const c = localStorage.getItem(PENDING_KEY); if (c) localStorage.removeItem(PENDING_KEY); return c; } catch { return null; }
}

// One redemption of a waiting /join code per page; every hook that asks "member?" waits for it first.
let pendingRedeem: Promise<void> | null = null;
function redeemPendingOnce(): Promise<void> {
  if (pendingRedeem) return pendingRedeem;
  const code = takePendingInvite();
  if (!code) return Promise.resolve();
  pendingRedeem = redeemInvite(code).then(() => undefined).finally(() => { pendingRedeem = null; });
  return pendingRedeem;
}

export async function redeemInvite(code: string): Promise<"joined" | "already" | "invalid" | "error"> {
  const { data, error } = await (supabase as any).rpc("redeem_invite", { p_code: code.trim() });
  if (error) return "error";
  return data === "joined" || data === "already" || data === "invalid" ? data : "error";
}

const memberCache = new Map<string, boolean>();
export function setMember(userId: string, value: boolean) { memberCache.set(userId, value); }

/** Whether the signed-in user may post; undefined while unknown. Redeems a waiting /join code first. */
export function useIsMember(userId: string | null | undefined): boolean | undefined {
  const [v, setV] = useState<boolean | undefined>(userId ? memberCache.get(userId) : undefined);
  useEffect(() => {
    if (!userId) { setV(undefined); return; }
    let alive = true;
    void (async () => {
      await redeemPendingOnce();
      const { data, error } = await (supabase as any).rpc("am_i_member");
      if (!alive) return;
      if (error) { setV(undefined); return; }
      memberCache.set(userId, data === true);
      setV(data === true);
    })();
    return () => { alive = false; };
  }, [userId]);
  return v;
}

/** The database's refusal for a non-member's post, in words. */
export function isInviteOnlyError(e: { message?: string } | null | undefined): boolean {
  return !!e?.message && e.message.includes("invite_only");
}
export const INVITE_ONLY_MESSAGE = "Posting is invite only for now. Ask a Founding Member for an invite link, or enter a code in Settings > Invite friends.";

/** Redeems a code waiting from a /join link as soon as someone is signed in (used by the nav on every page). */
export function useRedeemPendingInvite(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    let code: string | null = null;
    try { code = localStorage.getItem(PENDING_KEY); } catch { code = null; }
    if (!code) return;
    void redeemPendingOnce();
  }, [userId]);
}
