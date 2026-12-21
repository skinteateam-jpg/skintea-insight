import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useOwnSettings, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/makeup")({
  component: MakeupSettings,
  head: () => ({ meta: [{ title: "For makeup artists · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// 2026-12-20: asked once here, never in the post form. Only people who turn it on see "This is my work on a client"
// when they post their own makeup; Skintea then files that post as A1 (the artist's work on a client).
// profiles.is_makeup_pro: only its owner can change it and no page shows it to anyone else. Note (Lovable check, 2026-12-20):
// signed-in members can still read other members' values through the API (policy "Profiles are viewable by everyone");
// closing that needs a database change and waits for Chi.
function MakeupSettings() {
  const { userId } = useSessionUser();
  const { row, setRow, error: loadError } = useOwnSettings(userId);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);

  async function toggle() {
    if (!row || !userId || saving) return;
    const next = !row.is_makeup_pro;
    setRow({ ...row, is_makeup_pro: next });
    setSaveError(false);
    setSaving(true);
    const res = await (supabase as any).from("profiles").update({ is_makeup_pro: next }).eq("user_id", userId);
    setSaving(false);
    if (res.error) { setRow({ ...row, is_makeup_pro: !next }); setSaveError(true); }
  }

  const on = !!row?.is_makeup_pro;
  return (
    <SettingsShell title="For makeup artists" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "24px 16px", display: "grid", gap: 16 }}>
        {loadError && <Note>Couldn't load this setting. Try again.</Note>}
        {row && (
          <button type="button" role="switch" aria-checked={on} onClick={() => void toggle()}
            style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, padding: "0 14px", border: `1px solid ${S.line}`, borderRadius: 12, background: "#fff", fontFamily: S.font, textAlign: "left", cursor: "pointer", color: S.ink }}>
            <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>I do makeup professionally</span>
            <span aria-hidden style={{ width: 48, height: 28, borderRadius: 14, background: on ? S.accent : "#D9CEC4", position: "relative", flexShrink: 0, transition: "background 0.15s" }}>
              <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 22, height: 22, borderRadius: "50%", background: "#fff", transition: "left 0.15s" }} />
            </span>
          </button>
        )}
        {saveError && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't save. Try again.</div>}
        <div style={{ fontSize: 14, lineHeight: 1.55 }}>
          Turn this on if you do makeup for clients. When it's on, the post form shows a chip: <strong>This is my work on a client</strong>.
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: S.muted }}>
          <Lock size={16} aria-hidden /> Only you see this setting. It never shows on your profile.
        </div>
      </div>
    </SettingsShell>
  );
}
