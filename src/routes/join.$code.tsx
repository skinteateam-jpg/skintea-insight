import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import AppFrame from "@/components/AppFrame";
import { S } from "@/components/SettingsParts";
import { useSessionUser } from "@/lib/session";
import { redeemInvite, savePendingInvite, setMember } from "@/lib/invites";

export const Route = createFileRoute("/join/$code")({
  component: JoinPage,
  head: () => ({ meta: [{ title: "You're invited · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// An invite link. Signed out: the code waits in this browser and is redeemed right after sign up or sign in.
function JoinPage() {
  const { code } = Route.useParams();
  const { userId } = useSessionUser();
  const navigate = useNavigate();
  const [state, setState] = useState<"idle" | "busy" | "joined" | "already" | "invalid" | "error">("idle");

  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null) { savePendingInvite(code); return; }
    setState("busy");
    void redeemInvite(code).then((r) => {
      if (r === "joined" || r === "already") setMember(userId, true);
      setState(r);
    });
  }, [userId, code]);

  const box = (title: string, body: string, action?: { label: string; to: string }) => (
    <div style={{ maxWidth: 420, margin: "0 auto", padding: "48px 16px", display: "grid", gap: 14, fontFamily: S.font, color: S.ink }}>
      <h1 style={{ margin: 0, fontFamily: S.heading, fontSize: 26 }}>{title}</h1>
      <div style={{ fontSize: 15, lineHeight: 1.55 }}>{body}</div>
      {action && <Link to={action.to} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, borderRadius: 10, background: S.ink, color: "#fff", fontSize: 15, fontWeight: 700, textDecoration: "none" }}>{action.label}</Link>}
    </div>
  );

  let content;
  if (userId === null) {
    content = (
      <div style={{ maxWidth: 420, margin: "0 auto", padding: "48px 16px", display: "grid", gap: 14, fontFamily: S.font, color: S.ink }}>
        <h1 style={{ margin: 0, fontFamily: S.heading, fontSize: 26 }}>You're invited to Skintea</h1>
        <div style={{ fontSize: 15, lineHeight: 1.55 }}>Skintea is starting with a small group of Founding Members so every review is real. Create an account and you can post right away.</div>
        <button type="button" onClick={() => void navigate({ to: "/signup" })} style={{ minHeight: 48, borderRadius: 10, border: "none", background: S.accent, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700 }}>Create an account</button>
        <Link to="/login" style={{ textAlign: "center", fontSize: 14, color: S.ink, minHeight: 44, display: "grid", placeItems: "center" }}>I already have an account</Link>
      </div>
    );
  } else if (state === "joined") content = box("You're in", "You're a Founding Member now. Share what you actually use.", { label: "Go to Tea", to: "/tea" });
  else if (state === "already") content = box("You're already a member", "You can post on Tea any time.", { label: "Go to Tea", to: "/tea" });
  else if (state === "invalid") content = box("This invite doesn't work", "It may have been used already. Ask your friend for a new link.", { label: "Go to Skintea", to: "/" });
  else if (state === "error") content = box("Something went wrong", "Couldn't check this invite. Reload to try again.");
  else content = box("Checking your invite…", "");

  return <AppFrame>{content}</AppFrame>;
}
