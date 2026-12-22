import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAdminGate } from "@/components/AdminGate";
import { S } from "@/components/SettingsParts";
import { SITE_URL } from "@/lib/invites";

export const Route = createFileRoute("/admin/invites")({ component: AdminInvites });

// Founding Members: admins make single-use invite links for the first members (e.g. UCLA / USC students).
function AdminInvites() {
  const allowed = useAdminGate();
  const [count, setCount] = useState(5);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function make() {
    setBusy(true); setError(null);
    const { data, error: e } = await (supabase as any).rpc("admin_create_invites", { p_count: count });
    setBusy(false);
    if (e) { setError(e.message); return; }
    setCodes((data ?? []) as string[]);
  }
  if (!allowed) return null;
  const links = codes.map((c) => `${SITE_URL}/join/${c}`);
  return (
    <div style={{ maxWidth: 640, margin: "0 auto", padding: 16, fontFamily: S.font, color: S.ink, display: "grid", gap: 12 }}>
      <Link to="/admin" style={{ fontSize: 13, color: S.muted }}>Admin</Link>
      <h1 style={{ fontFamily: S.heading, fontSize: 24, margin: 0 }}>Invite links</h1>
      <div style={{ fontSize: 14, lineHeight: 1.5 }}>Each link works once. Whoever joins with it becomes a Founding Member and gets 3 links of their own.</div>
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>How many
        <input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
          style={{ width: 80, minHeight: 44, border: `1px solid ${S.line}`, borderRadius: 8, padding: "0 10px", fontSize: 16 }} />
      </label>
      <button type="button" onClick={() => void make()} disabled={busy} style={{ minHeight: 48, borderRadius: 10, border: "none", background: S.ink, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700 }}>{busy ? "Making…" : "Make links"}</button>
      {error && <div role="alert" style={{ color: S.accent, fontSize: 13 }}>{error}</div>}
      {links.length > 0 && (
        <>
          <textarea readOnly value={links.join("\n")} rows={Math.min(12, links.length + 1)} style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${S.line}`, borderRadius: 10, padding: 12, fontSize: 14 }} />
          <button type="button" onClick={() => void navigator.clipboard.writeText(links.join("\n"))} style={{ minHeight: 44, borderRadius: 10, border: `1px solid ${S.line}`, background: "#fff", fontFamily: S.font, fontSize: 14 }}>Copy all</button>
        </>
      )}
    </div>
  );
}
