import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAdminGate } from "@/components/AdminGate";
import { S } from "@/components/SettingsParts";

export const Route = createFileRoute("/admin/feedback")({ component: AdminFeedback });

type Row = { id: string; email: string | null; message: string; page: string | null; created_at: string; handled_at: string | null };

function AdminFeedback() {
  const allowed = useAdminGate();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!allowed) return;
    void (supabase as any).from("feedback").select("id, email, message, page, created_at, handled_at").order("created_at", { ascending: false }).limit(200)
      .then(({ data, error: e }: any) => { if (e) setError(e.message); else setRows(data ?? []); });
  }, [allowed]);

  async function toggle(r: Row) {
    const next = r.handled_at ? null : new Date().toISOString();
    const { error: e } = await (supabase as any).from("feedback").update({ handled_at: next }).eq("id", r.id);
    if (e) { setError(e.message); return; }
    setRows((prev) => (prev ?? []).map((x) => (x.id === r.id ? { ...x, handled_at: next } : x)));
  }

  if (!allowed) return null;
  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: 16, fontFamily: S.font, color: S.ink }}>
      <Link to="/admin" style={{ fontSize: 13, color: S.muted }}>Admin</Link>
      <h1 style={{ fontFamily: S.heading, fontSize: 24 }}>Feedback</h1>
      {error && <div role="alert" style={{ color: S.accent, fontSize: 13 }}>{error}</div>}
      {rows && rows.length === 0 && <div style={{ fontSize: 14, color: S.muted }}>No feedback yet.</div>}
      {rows?.map((r) => (
        <div key={r.id} style={{ border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", padding: 14, marginBottom: 10, opacity: r.handled_at ? 0.6 : 1 }}>
          <div style={{ fontSize: 12, color: S.muted }}>{new Date(r.created_at).toLocaleString("en-US")} · {r.email ?? "no email"}</div>
          <div style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap", margin: "8px 0" }}>{r.message}</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {r.email && <a href={`mailto:${r.email}?subject=${encodeURIComponent("Your Skintea feedback")}`} style={{ fontSize: 13, color: S.ink, minHeight: 44, display: "inline-flex", alignItems: "center" }}>Reply by email</a>}
            <button type="button" onClick={() => void toggle(r)} style={{ minHeight: 44, padding: "0 12px", borderRadius: 8, border: `1px solid ${S.line}`, background: "#fff", fontFamily: S.font, fontSize: 13 }}>{r.handled_at ? "Mark not done" : "Mark done"}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
