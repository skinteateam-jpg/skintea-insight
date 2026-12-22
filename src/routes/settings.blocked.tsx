import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useSessionUser } from "@/components/SettingsParts";
import { unblockUser } from "@/lib/blocks";

export const Route = createFileRoute("/settings/blocked")({
  component: BlockedAccounts,
  head: () => ({ meta: [{ title: "Blocked accounts · Skintea" }, { name: "robots", content: "noindex" }] }),
});

type Row = { user_id: string; username: string | null; avatar_url: string | null; created_at: string };

function BlockedAccounts() {
  const { userId } = useSessionUser();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    void (supabase as any).rpc("my_blocks").then(({ data, error: e }: any) => {
      if (e) { setError("Couldn't load your blocked accounts. Try again."); return; }
      setRows((data ?? []) as Row[]);
    });
  }, [userId]);

  async function unblock(r: Row) {
    if (!userId) return;
    const e = await unblockUser(userId, r.user_id);
    if (e) { setError(`Couldn't unblock: ${e}`); return; }
    setRows((prev) => (prev ?? []).filter((x) => x.user_id !== r.user_id));
  }

  return (
    <SettingsShell title="Blocked accounts" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      {error && <div role="alert" style={{ padding: "16px 16px 0", fontSize: 13, color: S.accent }}>{error}</div>}
      {rows && rows.length === 0 && <div style={{ padding: 16 }}><Note>You haven't blocked anyone.</Note></div>}
      {rows?.map((r) => (
        <div key={r.user_id} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, padding: "0 16px", borderBottom: `1px solid ${S.line}` }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", background: "#EADFD6", overflow: "hidden", display: "grid", placeItems: "center", flexShrink: 0 }}>
            {r.avatar_url ? <img src={r.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <User size={18} color={S.muted} aria-hidden />}
          </div>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.username ? `@${r.username}` : "A member"}</span>
          <button type="button" onClick={() => void unblock(r)} style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, border: `1px solid ${S.line}`, background: "#fff", fontFamily: S.font, fontSize: 13, fontWeight: 600, color: S.ink }}>Unblock</button>
        </div>
      ))}
      <div style={{ padding: "12px 16px" }}><Note>You can block someone from their profile or a post.</Note></div>
    </SettingsShell>
  );
}
