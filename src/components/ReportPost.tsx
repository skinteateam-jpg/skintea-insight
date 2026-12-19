/* "Report this post" (stage 8, 2026-12-18). Open to everyone, signed in or not. Signed-out reporters leave an email.
 * Sending only files a report for an admin; nothing is hidden automatically. Rules: src/lib/postReports.ts. */
import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import { CAPTION, CARD_BORDER, CRIMSON, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { REPORT_DETAILS_MAX, REPORT_REASONS, reportProblem, type ReportReason } from "@/lib/postReports";

export default function ReportPost({ postId, userId }: { postId: string; userId: string | null }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<ReportReason | null>(null);
  const [details, setDetails] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [state, setState] = React.useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = React.useState<string | null>(null);
  const problem = reportProblem({ reason, details, email, signedIn: !!userId });

  async function send() {
    if (problem) { setError(problem); return; }
    setState("sending"); setError(null);
    const { error: insertError } = await (supabase as any).from("post_reports").insert({
      post_id: postId, reason, details: details.trim() || null, contact_email: email.trim() || null, reporter_id: userId,
    });
    if (insertError) {
      setState("idle");
      setError(insertError.code === "23505" ? "You already reported this post. We'll look at it." : "Couldn't send the report. Try again.");
      return;
    }
    setState("sent");
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        style={{ display: "block", margin: "16px auto 0", minHeight: 44, padding: "0 12px", background: "none", border: "none", color: CAPTION, fontSize: 13, textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer", fontFamily: SANS }}>
        Report this post
      </button>
    );
  }
  return (
    <section aria-label="Report this post" style={{ marginTop: 16, border: CARD_BORDER, borderRadius: 12, background: "#fff", padding: 16, fontFamily: SANS }}>
      {state === "sent" ? (
        <p role="status" style={{ margin: 0, fontSize: 14, color: ESPRESSO }}>Thanks. Your report was sent and we'll look at it.</p>
      ) : (
        <>
          <h2 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 600, color: ESPRESSO }}>Report this post</h2>
          <div role="radiogroup" aria-label="Reason" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {REPORT_REASONS.map((item) => (
              <button key={item.value} type="button" role="radio" aria-checked={reason === item.value} onClick={() => setReason(item.value)}
                style={{ minHeight: 44, textAlign: "left", padding: "0 14px", borderRadius: 10, border: `1px solid ${reason === item.value ? ESPRESSO : "#E8DDD4"}`, background: reason === item.value ? ESPRESSO : WARM_WHITE, color: reason === item.value ? WARM_WHITE : ESPRESSO, fontSize: 14, cursor: "pointer", fontFamily: SANS }}>
                {item.label}
              </button>
            ))}
          </div>
          <label style={{ display: "block", marginTop: 12, fontSize: 13, color: ESPRESSO }}>
            Details {reason === "copyright" || reason === "privacy" ? "" : <span style={{ color: CAPTION }}>(optional)</span>}
            <textarea value={details} onChange={(event) => setDetails(event.target.value)} maxLength={REPORT_DETAILS_MAX} rows={3}
              placeholder={reason === "copyright" ? "Where did you post it first? A link helps." : "What's wrong with this post?"}
              style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 4, border: CARD_BORDER, borderRadius: 10, padding: 10, fontSize: 16, fontFamily: SANS, color: ESPRESSO, background: WARM_WHITE, resize: "vertical" }} />
          </label>
          <label style={{ display: "block", marginTop: 10, fontSize: 13, color: ESPRESSO }}>
            Email {userId ? <span style={{ color: CAPTION }}>(optional)</span> : null}
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="So we can reply"
              style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 4, minHeight: 44, border: CARD_BORDER, borderRadius: 10, padding: "0 10px", fontSize: 16, fontFamily: SANS, color: ESPRESSO, background: WARM_WHITE }} />
          </label>
          {error && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, color: CRIMSON }}>{error}</p>}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button type="button" onClick={() => void send()} disabled={state === "sending"}
              style={{ minHeight: 44, padding: "0 18px", borderRadius: 999, border: "none", background: CRIMSON, color: WARM_WHITE, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
              {state === "sending" ? "Sending…" : "Send report"}
            </button>
            <button type="button" onClick={() => { setOpen(false); setError(null); }}
              style={{ minHeight: 44, padding: "0 14px", borderRadius: 999, border: CARD_BORDER, background: "#fff", color: ESPRESSO, fontSize: 14, cursor: "pointer", fontFamily: SANS }}>Cancel</button>
          </div>
        </>
      )}
    </section>
  );
}
