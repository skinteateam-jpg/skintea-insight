// Settings (Chi, 2026-12-20): an IG-style list opened from the gear on your own profile. Only the signed-in
// person sees any of it. Each row opens its own screen under /settings/.
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import AppFrame from "@/components/AppFrame";
import BottomNav from "@/components/BottomNav";
import { supabase } from "@/integrations/supabase/client";
import { skinTypeLabel } from "@/lib/skinTypes";
import { fetchOwnMakeupPro } from "@/lib/makeupPro";

export const S = {
  bg: "#FFFCF8",
  ink: "#1C0A00",
  accent: "#A8001C",
  line: "#E8DDD4",
  muted: "#6B5A4E",
  soft: "#F7F2EC",
  font: "'DM Sans', system-ui, sans-serif",
  heading: "Georgia, 'Times New Roman', serif",
} as const;

/** The signed-in user's id; undefined while loading, null when signed out. */
export function useSessionUser(): { userId: string | null | undefined; email: string | null } {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setUserId(data.session?.user?.id ?? null);
      setEmail(data.session?.user?.email ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
      setEmail(session?.user?.email ?? null);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);
  return { userId, email };
}

export type OwnSettings = { username: string | null; skin_type: string | null; is_makeup_pro: boolean };

/** The signed-in user's own profile row (owner-only columns). null until loaded or when it cannot be read. */
export function useOwnSettings(userId: string | null | undefined) {
  const [row, setRow] = useState<OwnSettings | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!userId) { setRow(null); return; }
    let alive = true;
    void Promise.all([
      (supabase as any).from("profiles").select("username, skin_type").eq("user_id", userId).maybeSingle(),
      fetchOwnMakeupPro(userId),
    ]).then(([res, pro]: [any, boolean | null]) => {
      if (!alive) return;
      if (res.error || pro === null) { setError(true); return; }
      setRow({
        username: res.data?.username ?? null,
        skin_type: res.data?.skin_type ?? null,
        is_makeup_pro: pro,
      });
    });
    return () => { alive = false; };
  }, [userId]);
  return { row, setRow, error };
}

export function SettingsShell({ title, back, children, userId }: {
  title: string;
  back: { to: string; label: string };
  children: ReactNode;
  userId: string | null | undefined;
}) {
  return (
    <AppFrame>
      <div style={{ background: S.bg, minHeight: "100vh", color: S.ink, fontFamily: S.font, paddingBottom: 96 }}>
        <header style={{ position: "sticky", top: 0, zIndex: 30, background: S.bg, display: "flex", alignItems: "center", gap: 4, height: 56, padding: "0 8px", borderBottom: `1px solid ${S.line}` }}>
          <Link to={back.to} aria-label={back.label} style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", color: S.ink }}>
            <ChevronLeft size={22} aria-hidden />
          </Link>
          <h1 style={{ margin: 0, fontFamily: S.heading, fontSize: 20, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h1>
        </header>
        {userId === undefined ? null : userId === null ? <SignedOut /> : children}
      </div>
      <BottomNav />
    </AppFrame>
  );
}

function SignedOut() {
  return (
    <div style={{ padding: "24px 16px", display: "grid", gap: 12 }}>
      <div style={{ fontSize: 15 }}>Sign in to see your settings.</div>
      <Link to="/login" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, borderRadius: 10, background: S.ink, color: "#fff", fontSize: 15, fontWeight: 700, textDecoration: "none" }}>Sign in</Link>
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div style={{ padding: "24px 16px 8px", fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted }}>{children}</div>;
}

export function RowGroup({ children }: { children: ReactNode }) {
  return <div style={{ borderTop: `1px solid ${S.line}` }}>{children}</div>;
}

export function SettingsRow({ to, label, value }: { to: string; label: string; value?: string | null }) {
  return (
    <Link to={to} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, padding: "0 16px", borderBottom: `1px solid ${S.line}`, color: S.ink, textDecoration: "none" }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500 }}>{label}</span>
      {value ? <span style={{ fontSize: 14, color: S.muted, maxWidth: "45%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</span> : null}
      <ChevronRight size={16} color={S.muted} aria-hidden />
    </Link>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 13, color: S.muted, lineHeight: 1.5 }}>{children}</div>;
}

// A member sets a username here; without one nobody can post under their name, and /profile/$username cannot exist.
// Lowercase letters, numbers and underscores, 3 to 20 characters. Unique in the database (profiles_username_key).
// Set once: there is no way to change it afterwards yet (a change would break links to /profile/<old name>).
export function UsernameSetter({ userId, onSaved, compact = false }: { userId: string; onSaved?: (name: string) => void; compact?: boolean }) {
  const [value, setValue] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "taken" | "invalid" | "error">("idle");
  const [saved, setSaved] = useState<string | null>(null);
  if (saved) return <div style={{ fontSize: 12, marginTop: 6 }}>Saved as <strong>@{saved}</strong></div>;
  async function save() {
    const name = value.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) { setState("invalid"); return; }
    setState("saving");
    const { error, count } = await supabase.from("profiles").update({ username: name }, { count: "exact" }).eq("user_id", userId);
    let err = error;
    if (!err && count === 0) err = (await supabase.from("profiles").insert({ user_id: userId, username: name })).error;
    if (err) { setState((err as any).code === "23505" ? "taken" : "error"); return; }
    setSaved(name);
    onSaved?.(name);
  }
  const h = compact ? 32 : 48;
  return (
    <div style={{ marginTop: compact ? 8 : 0 }}>
      <label htmlFor="username-input" style={{ display: "block", fontSize: compact ? 11 : 13, fontWeight: 700, color: compact ? "#999999" : S.ink, marginBottom: compact ? 4 : 6 }}>
        Choose a username to post under your name
      </label>
      <div style={{ display: "flex", gap: 6 }}>
        <input id="username-input" value={value} onChange={(e) => { setValue(e.target.value); setState("idle"); }} placeholder="username"
          maxLength={20} autoCapitalize="none" autoComplete="off"
          style={{ flex: 1, minWidth: 0, minHeight: h, boxSizing: "border-box", fontSize: compact ? 13 : 16, padding: "6px 10px", border: `1px solid ${S.line}`, borderRadius: compact ? 8 : 10, background: "#fff" }} />
        <button type="button" onClick={() => void save()} disabled={state === "saving" || value.trim() === ""}
          style={{ fontSize: compact ? 12 : 15, fontWeight: 700, minHeight: h, padding: "6px 14px", borderRadius: compact ? 8 : 10, border: "none", background: S.ink, color: "#fff", opacity: state === "saving" ? 0.6 : 1 }}>
          {state === "saving" ? "Saving" : "Save"}
        </button>
      </div>
      {state === "invalid" && <div style={{ fontSize: 12, color: S.accent, marginTop: 4 }}>3 to 20 characters: lowercase letters, numbers and underscores.</div>}
      {state === "taken" && <div style={{ fontSize: 12, color: S.accent, marginTop: 4 }}>That username is taken.</div>}
      {state === "error" && <div style={{ fontSize: 12, color: S.accent, marginTop: 4 }}>Couldn't save. Try again.</div>}
    </div>
  );
}

/** Same order as the profile header: the skin quiz result on this device first, then the stored profiles.skin_type. */
export function useOwnSkinTypeLabel(stored: string | null | undefined): string | null {
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("skintea.quizResult");
      if (raw) {
        const q = JSON.parse(raw);
        setLocal(skinTypeLabel(q?.skinType ?? q?.skinTypeLabel ?? q?.character));
      }
    } catch { /* unreadable quiz result: fall back to the stored value */ }
  }, []);
  return local ?? skinTypeLabel(stored);
}

