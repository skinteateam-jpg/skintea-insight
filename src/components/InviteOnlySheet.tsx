// Shown instead of the post form to a signed-in person who is not a Founding Member yet (Chi, 2026-12-21).
import { useState } from "react";
import { S } from "@/components/SettingsParts";
import { redeemInvite, setMember } from "@/lib/invites";

export default function InviteOnlySheet({ userId, onClose, onJoined }: { userId: string; onClose: () => void; onJoined: () => void }) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "invalid" | "error">("idle");
  async function join() {
    if (!code.trim()) return;
    setState("busy");
    const r = await redeemInvite(code);
    if (r === "joined" || r === "already") { setMember(userId, true); onJoined(); return; }
    setState(r === "invalid" ? "invalid" : "error");
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="invite-only-title" style={{ position: "fixed", inset: 0, zIndex: 80, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <button type="button" aria-label="Close" onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(28,10,0,.35)", border: "none" }} />
      <div style={{ position: "relative", width: "100%", maxWidth: 480, background: "#fff", borderRadius: "18px 18px 0 0", padding: "20px 16px 28px", display: "grid", gap: 12, fontFamily: S.font, color: S.ink }}>
        <h2 id="invite-only-title" style={{ margin: 0, fontFamily: S.heading, fontSize: 20 }}>Posting is invite only for now</h2>
        <div style={{ fontSize: 14, lineHeight: 1.55 }}>Skintea is starting with a small group of Founding Members so every review is real. You can still read, save and fire posts.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <input aria-label="Invite code" value={code} onChange={(e) => { setCode(e.target.value); setState("idle"); }} placeholder="Invite code" autoCapitalize="characters" autoComplete="off"
            style={{ flex: 1, minWidth: 0, minHeight: 48, boxSizing: "border-box", padding: "0 12px", border: `1px solid ${S.line}`, borderRadius: 10, fontFamily: S.font, fontSize: 16 }} />
          <button type="button" onClick={() => void join()} disabled={state === "busy" || !code.trim()}
            style={{ minHeight: 48, padding: "0 18px", borderRadius: 10, border: "none", background: S.ink, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700 }}>
            {state === "busy" ? "Joining…" : "Join"}
          </button>
        </div>
        {state === "invalid" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>That code doesn't work. It may have been used already.</div>}
        {state === "error" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't check the code. Try again.</div>}
        <div style={{ fontSize: 13, color: S.muted }}>Have a link from a friend? Open it and you're in.</div>
        <button type="button" onClick={onClose} style={{ minHeight: 44, border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 600, color: S.ink }}>Not now</button>
      </div>
    </div>
  );
}
