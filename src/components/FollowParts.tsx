// Follow buttons and totals (Chi, 2026-12-21). A button changes only after the write succeeds.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { S } from "@/components/SettingsParts";
import { countLabel, fetchFollowCounts, fetchIsFollowing, setFollowClinic, setFollowUser, useClinicFollows, type FollowCounts } from "@/lib/follows";

export function FollowPill({ on, busy, onClick, name, small, style }: {
  on: boolean; busy?: boolean; onClick: () => void; name: string; small?: boolean; style?: CSSProperties;
}) {
  return (
    <button type="button" aria-pressed={on} aria-label={on ? `Following ${name}, tap to unfollow` : `Follow ${name}`} disabled={busy}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      style={{
        minHeight: small ? 44 : 48, padding: "0 16px", borderRadius: 999, fontFamily: S.font, fontSize: small ? 13 : 15, fontWeight: 700,
        border: `1px solid ${on ? S.ink : S.accent}`, background: on ? S.bg : S.accent, color: on ? S.ink : S.bg,
        cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1, flexShrink: 0, ...style,
      }}>
      {on ? "Following" : "Follow"}
    </button>
  );
}

/** Follow a clinic. `onChanged` lets the page move its own total. Signed out it opens sign in. */
export function FollowClinicButton({ me, clinicId, name, small, style, onChanged }: {
  me: string | null | undefined; clinicId: string; name: string; small?: boolean; style?: CSSProperties; onChanged?: (on: boolean) => void;
}) {
  const mine = useClinicFollows(me);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const on = mine?.has(clinicId) ?? false;
  async function toggle() {
    if (!me) { navigate({ to: "/login" }).catch(() => {}); return; }
    setBusy(true);
    const err = await setFollowClinic(me, clinicId, !on);
    setBusy(false);
    if (err) { toast.error(err); return; }
    onChanged?.(!on);
  }
  // Signed in and not loaded yet: unknown, so not tappable.
  return <FollowPill on={on} busy={busy || me === undefined || (!!me && mine === null)} onClick={() => void toggle()} name={name} small={small} style={style} />;
}

export function Stat({ value, label, onClick }: { value: number | null; label: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <span style={{ display: "block", fontSize: 18, fontWeight: 700, lineHeight: 1.2, minHeight: 22 }}>{value ?? ""}</span>
      <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, fontSize: 12, color: S.muted }}>{label}</span>
    </>
  );
  const style: CSSProperties = { flex: 1, minWidth: 0, minHeight: 48, padding: 0, background: "none", border: "none", textAlign: "center", color: S.ink, fontFamily: S.font };
  return onClick ? <button type="button" onClick={onClick} style={{ ...style, cursor: "pointer" }}>{inner}</button> : <div style={style}>{inner}</div>;
}

/** Another member's profile: followers, following and Follow. The clinics they follow are never mentioned here. */
export function ProfileFollow({ me, them, username, blocked }: { me: string | null | undefined; them: string; username: string | null; blocked: boolean }) {
  const navigate = useNavigate();
  const [counts, setCounts] = useState<FollowCounts | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    setCounts(null);
    // Read again when a block changes: a block removes the follows between the two.
    void fetchFollowCounts(them).then((c) => { if (alive) setCounts(c); });
    return () => { alive = false; };
  }, [them, blocked]);
  useEffect(() => {
    let alive = true;
    setOn(null);
    if (me && me !== them) void fetchIsFollowing(me, them).then((v) => { if (alive) setOn(v); });
    return () => { alive = false; };
  }, [me, them, blocked]);

  async function toggle() {
    if (!me) { navigate({ to: "/login" }).catch(() => {}); return; }
    const next = !on;
    setBusy(true);
    const err = await setFollowUser(me, them, next);
    setBusy(false);
    if (err) { toast.error(err); return; }
    setOn(next);
    setCounts((c) => (c ? { ...c, followers: Math.max(0, c.followers + (next ? 1 : -1)) } : c));
  }

  return (
    <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
      <div style={{ display: "flex" }}>
        <Stat value={counts?.followers ?? null} label={countLabel(counts?.followers ?? 0, "follower", "followers")} />
        <Stat value={counts?.following ?? null} label="following" />
      </div>
      {me !== them && !blocked && (
        <FollowPill on={on === true} busy={busy || me === undefined || (!!me && on === null)} onClick={() => void toggle()} name={username ? `@${username}` : "this account"} style={{ width: "100%" }} />
      )}
    </div>
  );
}
