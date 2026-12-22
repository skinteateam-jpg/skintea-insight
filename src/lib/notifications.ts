// In-site notifications (Chi, 2026-12-21). Rows are written only by database triggers (migration
// notifications_invites_blocks_edit_feedback): answer, comment, reply, helpful, tried, hidden. Never by the app.
// The unread count is shared by the bell on the profile, the Profile tab dot and the desktop bell.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type NotificationKind = "answer" | "comment" | "reply" | "helpful" | "tried" | "hidden";
export type NotificationRow = {
  id: string; actor_id: string | null; kind: NotificationKind; post_id: string | null; comment_id: string | null;
  created_at: string; read_at: string | null;
};

let unread: number | null = null;
const listeners = new Set<(n: number | null) => void>();
function publish(n: number | null) { unread = n; for (const l of listeners) l(n); }

export async function refreshUnread(): Promise<void> {
  const { data, error } = await (supabase as any).rpc("unread_notification_count");
  publish(error ? null : Number(data ?? 0));
}

export async function markAllRead(): Promise<void> {
  const { error } = await (supabase as any).rpc("mark_notifications_read");
  if (!error) publish(0);
}

/** Unread notifications for the signed-in member; null while unknown or signed out. Re-checked on focus. */
export function useUnreadCount(userId: string | null | undefined): number | null {
  const [n, setN] = useState<number | null>(unread);
  useEffect(() => {
    listeners.add(setN);
    return () => { listeners.delete(setN); };
  }, []);
  useEffect(() => {
    if (userId === undefined) return; // still loading: keep the last known count, no blink
    if (!userId) { publish(null); return; }
    void refreshUnread();
    const onFocus = () => void refreshUnread();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(onFocus, 120_000);
    return () => { window.removeEventListener("focus", onFocus); window.clearInterval(timer); };
  }, [userId]);
  return userId === null ? null : n;
}

/** One line of text per notification; `who` is the actor's @name or null when unknown. Group counts come from the page. */
export function notificationText(kind: NotificationKind, who: string | null, others: number): string {
  const name = who ? `@${who}` : "Someone";
  const people = others > 0 ? `${name} and ${others} ${others === 1 ? "other" : "others"}` : name;
  switch (kind) {
    case "answer": return `${people} answered your question`;
    case "comment": return `${people} commented on your post`;
    case "reply": return `${people} replied to your comment`;
    // Who fired an answer is private (answer fires are owner-only), so this one never names anyone.
    case "helpful": return "Your answer was marked helpful";
    case "tried": return `${people} tried your look and posted it`;
    case "hidden": return "Skintea hid one of your posts after a report. Tap to see it.";
  }
}
