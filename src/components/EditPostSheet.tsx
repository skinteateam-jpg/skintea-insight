// Edit your own Tea post (Chi, 2026-12-21): title, caption, hashtags and each product's rating. Photos, products,
// links and the post's kind stay as posted. Saved only through edit_my_post, which also sets edited_at.
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { S } from "@/components/SettingsParts";
import { LOOK_VERDICTS, PRODUCT_VERDICTS } from "@/lib/lookVerdicts";
import type { LookTeaItem } from "@/components/LookTeaCard";

export default function EditPostSheet({ postId, title, body, hashtags, items, allowJustGot, onClose, onSaved }: {
  postId: string; title: string | null; body: string | null; hashtags: string[]; items: LookTeaItem[];
  /** "Just got it" is offered only where the post form offers it (looks). */
  allowJustGot: boolean;
  onClose: () => void; onSaved: () => void;
}) {
  const [t, setT] = useState(title ?? "");
  const [b, setB] = useState(body ?? "");
  const [tags, setTags] = useState(hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" "));
  const [verdicts, setVerdicts] = useState<Map<number, string | null>>(new Map(items.map((i) => [i.position, i.verdict])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const choices: readonly string[] = allowJustGot ? LOOK_VERDICTS : PRODUCT_VERDICTS;

  async function save() {
    if (!t.trim()) { setErr("Add a title"); return; }
    setBusy(true); setErr(null);
    const list = tags.split(/[\s,]+/).map((x) => x.replace(/^#+/, "").trim()).filter(Boolean);
    const { error } = await (supabase as any).rpc("edit_my_post", {
      p_post: postId,
      p_title: t.trim(),
      p_body: b,
      p_hashtags: list,
      p_verdicts: items.map((i) => ({ position: i.position, verdict: verdicts.get(i.position) ?? null })),
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSaved();
  }

  const field = { width: "100%", boxSizing: "border-box" as const, border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", padding: 12, fontFamily: S.font, fontSize: 16, color: S.ink };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="edit-post-title" style={{ position: "fixed", inset: 0, zIndex: 80, background: S.bg, overflowY: "auto", fontFamily: S.font, color: S.ink }}>
      <div style={{ position: "sticky", top: 0, zIndex: 1, background: S.bg, display: "flex", alignItems: "center", gap: 4, height: 56, padding: "0 8px", borderBottom: `1px solid ${S.line}` }}>
        <button type="button" onClick={onClose} style={{ minWidth: 44, minHeight: 44, border: "none", background: "none", fontFamily: S.font, fontSize: 15, color: S.ink }}>Cancel</button>
        <h1 id="edit-post-title" style={{ margin: 0, fontFamily: S.heading, fontSize: 20, flex: 1, textAlign: "center" }}>Edit post</h1>
        <button type="button" onClick={() => void save()} disabled={busy} style={{ minWidth: 44, minHeight: 44, border: "none", background: "none", fontFamily: S.font, fontSize: 15, fontWeight: 700, color: S.accent }}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: 16, display: "grid", gap: 16 }}>
        {err && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't save: {err}</div>}
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>Title
          <input value={t} onChange={(e) => setT(e.target.value)} maxLength={80} style={{ ...field, minHeight: 48 }} />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>Caption
          <textarea value={b} onChange={(e) => setB(e.target.value)} rows={5} style={{ ...field, lineHeight: 1.5, resize: "vertical" }} />
        </label>
        {items.length > 0 && (
          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Your ratings</div>
            <div style={{ border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff" }}>
              {items.map((i, idx) => {
                const name = [i.products?.brand, i.products?.name ?? i.free_name].filter(Boolean).join(" ") || `Product ${i.position}`;
                const current = verdicts.get(i.position) ?? null;
                return (
                  <label key={i.position} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 56, padding: "6px 12px", borderTop: idx ? `1px solid ${S.line}` : "none", fontSize: 14 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{name}{i.shade ? ` · ${i.shade}` : ""}</span>
                    <select value={current ?? ""} onChange={(e) => setVerdicts(new Map(verdicts).set(i.position, e.target.value || null))}
                      style={{ minHeight: 44, maxWidth: "48%", border: `1px solid ${S.line}`, borderRadius: 8, background: "#fff", fontFamily: S.font, fontSize: 14, fontWeight: 700, color: S.ink }}>
                      {i.verdict === null && <option value="">No rating</option>}
                      {choices.map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </label>
                );
              })}
            </div>
          </div>
        )}
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>Hashtags
          <input value={tags} onChange={(e) => setTags(e.target.value)} autoCapitalize="none" style={{ ...field, minHeight: 48 }} />
        </label>
        <div style={{ fontSize: 13, color: S.muted, lineHeight: 1.5 }}>Photos and products stay as posted. To change those, delete the post and post again. Your post will show "Edited".</div>
      </div>
    </div>
  );
}
