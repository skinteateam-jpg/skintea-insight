import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useSessionUser } from "@/components/SettingsParts";
import { INVITE_ONLY_MESSAGE, redeemInvite, setMember, useIsMember } from "@/lib/invites";

export const Route = createFileRoute("/settings/invite")({
  component: InviteSettings,
  head: () => ({ meta: [{ title: "Invite friends · Skintea" }, { name: "robots", content: "noindex" }] }),
});

type Invites = { unused: string[]; joined: { username: string | null; joined_at: string }[] };

function InviteSettings() {
  const { userId } = useSessionUser();
  const member = useIsMember(userId);
  const [data, setData] = useState<Invites | null>(null);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [joinState, setJoinState] = useState<"idle" | "busy" | "invalid" | "error">("idle");
  const [joinedNow, setJoinedNow] = useState(false);

  useEffect(() => {
    if (!userId || member !== true) return;
    let alive = true;
    void (supabase as any).rpc("my_invites").then(({ data: d, error: e }: any) => {
      if (!alive) return;
      if (e) { setError(true); return; }
      setData({ unused: d?.unused ?? [], joined: d?.joined ?? [] });
    });
    return () => { alive = false; };
  }, [userId, member, joinedNow]);

  const link = data?.unused[0] ? `${window.location.origin}/join/${data.unused[0]}` : null;

  async function share() {
    if (!link) return;
    const text = "Join me on Skintea, honest beauty reviews by skin type.";
    try {
      if (navigator.share) { await navigator.share({ title: "Skintea invite", text, url: link }); return; }
      await navigator.clipboard.writeText(link);
      setNote("Link copied.");
    } catch { /* the person closed the share sheet */ }
  }

  async function join() {
    if (!userId || !code.trim()) return;
    setJoinState("busy");
    const r = await redeemInvite(code);
    if (r === "joined" || r === "already") { setMember(userId, true); setJoinedNow(true); setJoinState("idle"); window.location.reload(); return; }
    setJoinState(r === "invalid" ? "invalid" : "error");
  }

  return (
    <SettingsShell title="Invite friends" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "22px 16px", display: "grid", gap: 16 }}>
        {member === false && (
          <>
            <div style={{ fontSize: 15, lineHeight: 1.55 }}>{INVITE_ONLY_MESSAGE.split(" Ask")[0]} You can still read, save and fire posts.</div>
            <label htmlFor="invite-code" style={{ fontSize: 13, fontWeight: 700 }}>Have an invite code?</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="invite-code" value={code} onChange={(e) => { setCode(e.target.value); setJoinState("idle"); }} autoCapitalize="characters" autoComplete="off" placeholder="Invite code"
                style={{ flex: 1, minWidth: 0, minHeight: 48, boxSizing: "border-box", padding: "0 14px", border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", fontFamily: S.font, fontSize: 16 }} />
              <button type="button" onClick={() => void join()} disabled={joinState === "busy" || !code.trim()}
                style={{ minHeight: 48, padding: "0 18px", borderRadius: 10, border: "none", background: S.ink, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700 }}>
                {joinState === "busy" ? "Joining…" : "Join"}
              </button>
            </div>
            {joinState === "invalid" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>That code doesn't work. It may have been used already.</div>}
            {joinState === "error" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't check the code. Try again.</div>}
          </>
        )}
        {member === true && (
          <>
            <div style={{ fontSize: 15, lineHeight: 1.55 }}>Posting on Skintea is invite only for now. Anyone can read. Share your link with friends who'll post honest reviews.</div>
            {error && <Note>Couldn't load your invites. Try again.</Note>}
            {data && (
              <>
                <div style={{ padding: 16, border: `1px solid ${S.line}`, borderRadius: 12, background: "#fff" }}>
                  <div style={{ fontSize: 13, color: S.muted }}>You have</div>
                  <div style={{ fontSize: 26, fontWeight: 700 }}>{data.unused.length} {data.unused.length === 1 ? "invite" : "invites"} left</div>
                </div>
                {link && (
                  <>
                    <input aria-label="Your invite link" value={link} readOnly
                      style={{ minHeight: 48, boxSizing: "border-box", padding: "0 12px", border: `1px solid ${S.line}`, borderRadius: 10, background: S.soft, color: S.muted, fontFamily: S.font, fontSize: 14, minWidth: 0 }} />
                    <button type="button" onClick={() => void share()}
                      style={{ minHeight: 48, borderRadius: 10, border: "none", background: S.ink, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
                      Share invite link
                    </button>
                    {note && <Note>{note}</Note>}
                  </>
                )}
                {data.joined.length > 0 && (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted, margin: "8px 0" }}>Joined with your link</div>
                    {data.joined.map((j, i) => (
                      <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 48 }}>
                        <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#EADFD6", display: "grid", placeItems: "center" }}><User size={16} color={S.muted} aria-hidden /></div>
                        <span style={{ flex: 1 }}>{j.username ? `@${j.username}` : "A new member"}</span>
                        <span style={{ fontSize: 13, color: S.muted }}>{new Date(j.joined_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                      </div>
                    ))}
                  </div>
                )}
                <Note>A link works once. When a friend joins with it, you get a new one, up to 3 at a time.</Note>
              </>
            )}
          </>
        )}
      </div>
    </SettingsShell>
  );
}
