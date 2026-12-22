import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell } from "@/components/SettingsParts";
import { useSessionUser } from "@/lib/session";
import { markAllRead, notificationText, type NotificationRow } from "@/lib/notifications";
import { useBlockedIds } from "@/lib/blocks";

export const Route = createFileRoute("/notifications")({
  component: NotificationsPage,
  head: () => ({ meta: [{ title: "Notifications · Skintea" }, { name: "robots", content: "noindex" }] }),
});

type Group = { key: string; rows: NotificationRow[]; unread: boolean };

// "helpful" rows on the same answer are shown as one line; every other notification is one row.
function groupRows(rows: NotificationRow[]): Group[] {
  const out: Group[] = [];
  const byKey = new Map<string, Group>();
  for (const r of rows) {
    const key = r.kind === "helpful" && r.comment_id ? `helpful:${r.comment_id}:${r.read_at ? "r" : "u"}` : r.id;
    const g = byKey.get(key);
    if (g) { g.rows.push(r); continue; }
    const ng = { key, rows: [r], unread: !r.read_at };
    byKey.set(key, ng); out.push(ng);
  }
  return out;
}

function when(iso: string): string {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function NotificationsPage() {
  const { userId } = useSessionUser();
  const blocked = useBlockedIds(userId);
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [people, setPeople] = useState<Map<string, { username: string | null; avatar_url: string | null }>>(new Map());
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void (async () => {
      const { data, error: readError } = await (supabase as any).from("notifications")
        .select("id, actor_id, kind, post_id, comment_id, created_at, read_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
      if (!alive) return;
      if (readError) { setError(true); return; }
      const list = (data ?? []) as NotificationRow[];
      setRows(list);
      const ids = [...new Set(list.map((r) => r.actor_id).filter((x): x is string => !!x))];
      if (ids.length) {
        const p = await supabase.from("profiles").select("user_id, username, avatar_url").in("user_id", ids);
        if (alive && !p.error) setPeople(new Map((p.data ?? []).map((r: any) => [r.user_id, { username: r.username ?? null, avatar_url: r.avatar_url ?? null }])));
      }
      // Opening the page counts as seeing everything on it.
      if (list.some((r) => !r.read_at)) void markAllRead();
    })();
    return () => { alive = false; };
  }, [userId]);

  const visible = (rows ?? []).filter((r) => !r.actor_id || !blocked.has(r.actor_id));
  const groups = groupRows(visible);
  const fresh = groups.filter((g) => g.unread);
  const earlier = groups.filter((g) => !g.unread);

  const renderGroup = (g: Group) => {
    const first = g.rows[0];
    const actor = first.actor_id ? people.get(first.actor_id) : undefined;
    const text = notificationText(first.kind, actor?.username ?? null, g.rows.length - 1);
    const inner = (
      <>
        <div style={{ width: 40, height: 40, borderRadius: "50%", background: first.kind === "hidden" ? S.ink : "#EADFD6", overflow: "hidden", flexShrink: 0, display: "grid", placeItems: "center" }}>
          {actor?.avatar_url ? <img src={actor.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : first.kind === "hidden" ? null : <User size={18} color={S.muted} aria-hidden />}
        </div>
        <div style={{ flex: 1, minWidth: 0, fontSize: 14, lineHeight: 1.45, fontWeight: g.unread ? 600 : 400 }}>
          {text}
          <div style={{ fontSize: 12, color: S.muted, fontWeight: 400, marginTop: 2 }}>{when(first.created_at)}</div>
        </div>
      </>
    );
    const style = { display: "flex", alignItems: "flex-start", gap: 12, minHeight: 56, padding: "12px 16px", borderBottom: `1px solid ${S.line}`, color: S.ink, textDecoration: "none" } as const;
    return first.post_id
      ? <Link key={g.key} to="/tea-products/$postId" params={{ postId: first.post_id }} hash={first.comment_id ? "comments" : undefined} style={style}>{inner}</Link>
      : <div key={g.key} style={style}>{inner}</div>;
  };

  return (
    <SettingsShell title="Notifications" back={{ to: "/skin-profile", label: "Back to your profile" }} userId={userId} signedOutText="Sign in to see your notifications.">
      {error && <div style={{ padding: 16 }}><Note>Couldn't load your notifications. Try again.</Note></div>}
      {rows && groups.length === 0 && (
        <div style={{ padding: "32px 16px", textAlign: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Nothing yet</div>
          <div style={{ marginTop: 6 }}><Note>When someone answers, replies to or tries your posts, you'll see it here.</Note></div>
        </div>
      )}
      {fresh.length > 0 && <div style={{ padding: "20px 16px 8px", fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted }}>New</div>}
      {fresh.map(renderGroup)}
      {earlier.length > 0 && <div style={{ padding: "20px 16px 8px", fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted }}>Earlier</div>}
      {earlier.map(renderGroup)}
    </SettingsShell>
  );
}
