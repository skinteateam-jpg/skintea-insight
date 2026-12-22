import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/help")({
  component: HelpSettings,
  head: () => ({ meta: [{ title: "Help and feedback · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// Help and feedback (Chi, 2026-12-21): saved to public.feedback; admins read it at /admin/feedback.
function HelpSettings() {
  const { userId, email } = useSessionUser();
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    if (!userId || !text.trim()) return;
    setState("sending"); setErr(null);
    const { error } = await (supabase as any).from("feedback").insert({ user_id: userId, email, message: text.trim().slice(0, 4000), page: "settings" });
    if (error) { setState("error"); setErr(error.message); return; }
    setState("sent"); setText("");
  }

  return (
    <SettingsShell title="Help and feedback" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "22px 16px", display: "grid", gap: 14 }}>
        <div style={{ fontSize: 15, lineHeight: 1.55 }}>Something not working, or an idea for Skintea? Tell us. A real person reads every message.</div>
        {state === "sent" ? (
          <div role="status" style={{ padding: 14, borderRadius: 10, background: "#F7EFE8", fontSize: 14 }}>Thanks, we got it. We'll reply to {email ?? "your account email"} if we need more.</div>
        ) : (
          <>
            <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>What's going on?
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={4000} placeholder="Type here"
                style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", padding: 12, fontFamily: S.font, fontSize: 16, lineHeight: 1.5, color: S.ink, resize: "vertical" }} />
            </label>
            <button type="button" onClick={() => void send()} disabled={state === "sending" || !text.trim()}
              style={{ minHeight: 48, borderRadius: 10, border: "none", background: text.trim() ? S.ink : "#D9CEC4", color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700 }}>
              {state === "sending" ? "Sending…" : "Send"}
            </button>
            {state === "error" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't send{err ? `: ${err}` : ""}. Try again.</div>}
          </>
        )}
        <Note>We'll reply to your account email. You can also write to hello@getskintea.com.</Note>
      </div>
    </SettingsShell>
  );
}
