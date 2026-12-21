import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/login")({
  component: LoginSettings,
  head: () => ({ meta: [{ title: "Email and password · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// Changing the password uses the same reset email as /reset-password (the link lands there to set the new one).
// Changing the email is not built (Chi, 2026-12-20).
function LoginSettings() {
  const { userId, email } = useSessionUser();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);

  async function sendReset() {
    if (!email) return;
    setState("sending"); setErr(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    if (error) { setState("error"); setErr(error.message); return; }
    setState("sent");
  }

  return (
    <SettingsShell title="Email and password" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "24px 16px", display: "grid", gap: 16 }}>
        <div style={{ display: "grid", gap: 6 }}>
          <label htmlFor="own-email" style={{ fontSize: 13, fontWeight: 700 }}>Email</label>
          <input id="own-email" value={email ?? ""} readOnly
            style={{ minHeight: 48, boxSizing: "border-box", padding: "0 14px", border: `1px solid ${S.line}`, borderRadius: 10, background: S.soft, color: S.ink, fontFamily: S.font, fontSize: 16, minWidth: 0 }} />
          <Note>The email you sign in with.</Note>
        </div>
        <div style={{ display: "grid", gap: 8, paddingTop: 16, borderTop: `1px solid ${S.line}` }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Password</div>
          <button type="button" onClick={() => void sendReset()} disabled={!email || state === "sending" || state === "sent"}
            style={{ minHeight: 48, borderRadius: 10, border: `1px solid ${S.line}`, background: "#fff", color: S.ink, fontFamily: S.font, fontSize: 15, fontWeight: 600, cursor: "pointer", opacity: state === "sending" ? 0.6 : 1 }}>
            {state === "sending" ? "Sending…" : state === "sent" ? "Link sent" : "Change password"}
          </button>
          {state === "sent"
            ? <Note>We sent a link to {email}. Open it to set a new password.</Note>
            : <Note>We email you a link to set a new password.</Note>}
          {state === "error" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't send the link{err ? `: ${err}` : ""}. Try again.</div>}
        </div>
      </div>
    </SettingsShell>
  );
}
