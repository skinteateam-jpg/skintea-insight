// "Block @name" (Chi, 2026-12-21): a quiet link beside Report on a post and on a public profile, with a confirm sheet.
import { useState } from "react";
import { S } from "@/components/SettingsParts";
import { blockUser, unblockUser, useBlockedIds } from "@/lib/blocks";

export default function BlockUser({ me, them, username, style }: { me: string | null; them: string; username: string | null; style?: React.CSSProperties }) {
  const blocked = useBlockedIds(me);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!me || me === them) return null;
  const name = username ? `@${username}` : "this account";
  const isBlocked = blocked.has(them);

  async function run(fn: () => Promise<string | null>) {
    setBusy(true); setErr(null);
    const e = await fn();
    setBusy(false);
    if (e) { setErr(e); return; }
    setOpen(false);
  }

  return (
    <>
      <button type="button" onClick={() => (isBlocked ? void run(() => unblockUser(me, them)) : setOpen(true))} disabled={busy}
        style={{ background: "none", border: "none", padding: "0 4px", minHeight: 44, fontFamily: S.font, fontSize: 13, color: S.muted, cursor: "pointer", ...style }}>
        {isBlocked ? `Unblock ${name}` : `Block ${name}`}
      </button>
      {err && !open && <span role="alert" style={{ fontSize: 13, color: S.accent }}>{err}</span>}
      {open && (
        <div role="dialog" aria-modal="true" aria-labelledby="block-title" style={{ position: "fixed", inset: 0, zIndex: 80, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(28,10,0,.35)", border: "none" }} />
          <div style={{ position: "relative", width: "100%", maxWidth: 480, background: "#fff", borderRadius: "18px 18px 0 0", padding: "20px 16px 28px", display: "grid", gap: 12, fontFamily: S.font, color: S.ink }}>
            <h2 id="block-title" style={{ margin: 0, fontFamily: S.heading, fontSize: 20 }}>Block {name}?</h2>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
              <li>You won't see their posts, comments or answers.</li>
              <li>They can't comment on or answer your posts.</li>
              <li>You stop following each other.</li>
              <li>They aren't told you blocked them.</li>
            </ul>
            {err && <div role="alert" style={{ fontSize: 13, color: S.accent }}>Couldn't block: {err}</div>}
            <button type="button" onClick={() => void run(() => blockUser(me, them))} disabled={busy}
              style={{ minHeight: 48, borderRadius: 10, border: "none", background: S.accent, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700 }}>
              {busy ? "Blocking…" : "Block"}
            </button>
            <button type="button" onClick={() => setOpen(false)} style={{ minHeight: 48, borderRadius: 10, border: `1px solid ${S.line}`, background: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 600, color: S.ink }}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
