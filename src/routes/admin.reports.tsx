// Admin: reports (stage 8, 2026-12-18). Admins only; the database enforces the same. A report never hides anything
// by itself: an admin opens the post, then hides it (reversible) or marks the report "Not a problem". The queue shows
// how many of the author's posts were hidden before, and an admin can pause posting for someone who keeps doing it.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { reportReasonLabel, strikeLabel } from "@/lib/postReports";

export const Route = createFileRoute("/admin/reports")({
  head: () => ({ meta: [{ title: "Reports — Skintea Admin" }, { name: "robots", content: "noindex" }] }),
  component: AdminReports,
});

const ESPRESSO = "#1C0A00";
const CREAM = "#FFFCF8";
const BORDER = "#E8DDD4";
const CRIMSON = "#A8001C";
const MUTED = "#8A7A70";
const card: React.CSSProperties = { background: "#fff", border: `0.5px solid ${BORDER}`, borderRadius: 12, padding: 16, marginBottom: 12 };
const button: React.CSSProperties = { background: ESPRESSO, color: CREAM, border: "none", borderRadius: 8, minHeight: 44, padding: "0 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };
const ghost: React.CSSProperties = { ...button, background: "#fff", color: ESPRESSO, border: `1px solid ${BORDER}` };

type Report = {
  id: string; post_id: string; reason: string; details: string | null; contact_email: string | null; status: string; created_at: string;
  product_posts: { id: string; title: string | null; username: string | null; user_id: string; hidden_at: string | null } | null;
};

function AdminReports() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState(false);
  const [view, setView] = useState<"pending" | "done">("pending");
  const [reports, setReports] = useState<Report[]>([]);
  const [strikes, setStrikes] = useState<Map<string, number>>(new Map());
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adminId, setAdminId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (!cancelled) navigate({ to: "/" }); return; }
      const { data: profile } = await supabase.from("profiles").select("is_admin").eq("user_id", user.id).maybeSingle();
      if (cancelled) return;
      if (!profile?.is_admin) { navigate({ to: "/" }); return; }
      setAdminId(user.id);
      setAllowed(true);
    })();
    return () => { cancelled = true; };
  }, [navigate]);

  useEffect(() => { if (allowed) void reload(); }, [allowed, view]);

  async function reload() {
    const db = supabase as any;
    let query = db.from("post_reports")
      .select("id, post_id, reason, details, contact_email, status, created_at, product_posts(id, title, username, user_id, hidden_at)")
      .order("created_at", { ascending: view === "pending" }).limit(200);
    query = view === "pending" ? query.eq("status", "pending") : query.neq("status", "pending");
    const { data, error: loadError } = await query;
    if (loadError) { setError(`Couldn't load reports: ${loadError.message}`); return; }
    const rows = (data ?? []) as Report[];
    setReports(rows);
    const userIds = [...new Set(rows.map((row) => row.product_posts?.user_id).filter(Boolean) as string[])];
    if (!userIds.length) { setStrikes(new Map()); setBlocked(new Set()); return; }
    const [strikeRes, blockRes] = await Promise.all([
      db.rpc("admin_report_strikes", { p_user_ids: userIds }),
      db.from("posting_blocks").select("user_id").in("user_id", userIds),
    ]);
    if (strikeRes.error || blockRes.error) setError("Couldn't load strike counts or paused accounts. Reload to try again.");
    setStrikes(new Map(((strikeRes.error ? [] : strikeRes.data) ?? []).map((row: { user_id: string; hidden_posts: number }) => [row.user_id, row.hidden_posts] as [string, number])));
    setBlocked(new Set(((blockRes.error ? [] : blockRes.data) ?? []).map((row: { user_id: string }) => row.user_id)));
  }

  async function run(label: string, action: () => Promise<{ error: { message: string } | null }>) {
    if (busy) return;
    setBusy(true); setError(null); setNote(null);
    const { error: actionError } = await action();
    setBusy(false);
    if (actionError) { setError(`${label} failed: ${actionError.message}`); return; }
    setNote(`${label} done.`);
    await reload();
  }
  const db = supabase as any;

  if (!allowed) return <div style={{ minHeight: "100vh", background: CREAM }} />;
  return (
    <div style={{ minHeight: "100vh", background: CREAM, fontFamily: "DM Sans, sans-serif", color: ESPRESSO }}>
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "20px 16px 80px" }}>
        <Link to="/admin" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Admin</Link>
        <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 500, fontSize: 26, margin: "8px 0 12px" }}>Reports</h1>
        <div role="group" aria-label="Show" style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          {(["pending", "done"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)} style={view === value ? button : ghost}>
              {value === "pending" ? "To review" : "Decided"}
            </button>
          ))}
        </div>
        {error && <p role="alert" style={{ color: CRIMSON, fontSize: 13 }}>{error}</p>}
        {note && <p role="status" style={{ color: MUTED, fontSize: 13 }}>{note}</p>}
        {reports.length === 0 && <p style={{ fontSize: 13, color: MUTED }}>{view === "pending" ? "No reports to review." : "No decided reports yet."}</p>}
        {reports.map((report) => {
          const post = report.product_posts;
          const author = post?.user_id ?? null;
          const strike = author ? strikeLabel(strikes.get(author)) : null;
          return (
            <article key={report.id} style={card}>
              <div style={{ fontSize: 12, color: MUTED }}>{new Date(report.created_at).toLocaleString()} · {report.status}</div>
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{reportReasonLabel(report.reason)}</div>
              {report.details && <p style={{ fontSize: 14, margin: "6px 0 0", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{report.details}</p>}
              {report.contact_email && <div style={{ fontSize: 13, marginTop: 6 }}>Contact: <a href={`mailto:${report.contact_email}`} style={{ color: ESPRESSO }}>{report.contact_email}</a></div>}
              <div style={{ fontSize: 13, marginTop: 8, borderTop: `0.5px solid ${BORDER}`, paddingTop: 8 }}>
                Post: {post ? <a href={`/tea-products/${post.id}`} target="_blank" rel="noopener" style={{ color: ESPRESSO }}>{post.title || "Untitled"}</a> : "deleted"}
                {post?.username ? ` · @${post.username}` : ""}{post?.hidden_at ? " · hidden" : ""}
                {strike ? <span style={{ color: CRIMSON }}> · {strike}</span> : null}
                {author && blocked.has(author) ? <span style={{ color: CRIMSON }}> · posting paused</span> : null}
              </div>
              {post && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                  {post.hidden_at
                    ? <button type="button" style={ghost} disabled={busy} onClick={() => void run("Show the post again", () => db.rpc("admin_set_post_hidden", { p_post_id: post.id, p_hidden: false, p_reason: null }))}>Show again</button>
                    : <button type="button" style={button} disabled={busy} onClick={() => { if (window.confirm("Hide this post? Only its author and admins will see it.")) void run("Hide the post", () => db.rpc("admin_set_post_hidden", { p_post_id: post.id, p_hidden: true, p_reason: report.reason })); }}>Hide post</button>}
                  {report.status === "pending" && <button type="button" style={ghost} disabled={busy} onClick={() => void run("Not a problem", () => db.rpc("admin_dismiss_report", { p_report_id: report.id }))}>Not a problem</button>}
                  {author && (blocked.has(author)
                    ? <button type="button" style={ghost} disabled={busy} onClick={() => void run("Let them post again", () => db.from("posting_blocks").delete().eq("user_id", author))}>Let them post again</button>
                    : <button type="button" style={{ ...ghost, color: CRIMSON }} disabled={busy} onClick={() => { if (window.confirm("Pause posting for this account?")) void run("Pause posting", () => db.from("posting_blocks").insert({ user_id: author, reason: report.reason, created_by: adminId })); }}>Pause posting</button>)}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
