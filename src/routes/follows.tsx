import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Lock, User } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useSessionUser } from "@/components/SettingsParts";
import { FollowClinicButton, FollowPill } from "@/components/FollowParts";
import { clinicNewsLine, setFollowUser, type FollowPerson } from "@/lib/follows";

type Kind = "followers" | "following" | "clinics";
const KINDS: Kind[] = ["followers", "following", "clinics"];

// The signed-in member's own lists. Nobody else can open them: the rows behind them are the member's own.
export const Route = createFileRoute("/follows")({
  validateSearch: (search: Record<string, unknown>): { tab?: Kind } => ({
    tab: KINDS.includes(search.tab as Kind) ? (search.tab as Kind) : undefined,
  }),
  component: FollowsPage,
  head: () => ({ meta: [{ title: "Followers and following · Skintea" }, { name: "robots", content: "noindex" }] }),
});

function FollowsPage() {
  const { userId } = useSessionUser();
  const tab = Route.useSearch().tab ?? "following";
  return (
    <SettingsShell title="Followers and following" back={{ to: "/skin-profile", label: "Back to your profile" }} userId={userId} signedOutText="Sign in to see who you follow.">
      <nav aria-label="Follow lists" style={{ display: "flex", borderBottom: `1px solid ${S.line}` }}>
        {KINDS.map((k) => (
          <Link key={k} to="/follows" search={{ tab: k }} replace aria-current={tab === k ? "page" : undefined}
            style={{ flex: 1, minHeight: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 5, fontSize: 14, color: S.ink, textDecoration: "none", fontWeight: tab === k ? 700 : 400, borderBottom: `2px solid ${tab === k ? S.ink : "transparent"}` }}>
            {k === "clinics" && <Lock size={12} aria-label="Private" />}
            {k[0].toUpperCase() + k.slice(1)}
          </Link>
        ))}
      </nav>
      {userId && (tab === "clinics" ? <ClinicList me={userId} /> : <PeopleList key={tab} me={userId} kind={tab} />)}
    </SettingsShell>
  );
}

const rowStyle = { display: "flex", alignItems: "center", gap: 12, minHeight: 68, padding: "0 16px", borderBottom: `1px solid ${S.line}` } as const;
const nameStyle = { display: "block", fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;
const Failed = () => <div role="alert" style={{ padding: 16, fontSize: 13, color: S.accent }}>Couldn't load this list. Reload the page to try again.</div>;

function PeopleList({ me, kind }: { me: string; kind: "followers" | "following" }) {
  const [rows, setRows] = useState<FollowPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void (supabase as any).rpc("my_follow_list", { p_kind: kind }).then(({ data, error }: any) => {
      if (!alive) return;
      if (error) { setFailed(true); return; }
      setRows((data ?? []) as FollowPerson[]);
    });
    return () => { alive = false; };
  }, [kind, me]);

  // An unfollowed person stays in the list until the page is left, so a mistaken tap can be undone.
  async function toggle(p: FollowPerson) {
    setBusy(p.user_id);
    const err = await setFollowUser(me, p.user_id, !p.i_follow);
    setBusy(null);
    if (err) { toast.error(err); return; }
    setRows((prev) => (prev ?? []).map((x) => (x.user_id === p.user_id ? { ...x, i_follow: !p.i_follow } : x)));
  }

  if (failed) return <Failed />;
  if (!rows) return null;
  if (rows.length === 0) return <div style={{ padding: 16 }}><Note>{kind === "followers" ? "Nobody follows you yet." : "You don't follow anyone yet. Follow someone from their profile."}</Note></div>;
  return (
    <>
      {rows.map((p) => {
        const label = p.username ? `@${p.username}` : "A member";
        return (
          <div key={p.user_id} style={rowStyle}>
            <span style={{ width: 44, height: 44, borderRadius: "50%", background: "#EADFD6", overflow: "hidden", display: "grid", placeItems: "center", flexShrink: 0 }}>
              {p.avatar_url ? <img src={p.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <User size={18} color={S.muted} aria-hidden />}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              {p.username
                ? <Link to="/profile/$username" params={{ username: p.username }} style={{ ...nameStyle, color: S.ink, textDecoration: "none", padding: "12px 0" }}>{label}</Link>
                : <span style={nameStyle}>{label}</span>}
            </span>
            <FollowPill on={p.i_follow} busy={busy === p.user_id} onClick={() => void toggle(p)} name={label} small />
          </div>
        );
      })}
    </>
  );
}

type ClinicRow = { id: string; name: string; line: string };

function ClinicList({ me }: { me: string }) {
  const [rows, setRows] = useState<ClinicRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await (supabase as any).from("clinic_follows")
        .select("created_at, clinics!inner(id, name, neighborhood, listing_filter)")
        .eq("user_id", me).eq("clinics.listing_filter", "passed").order("created_at", { ascending: false });
      if (!alive) return;
      if (error) { setFailed(true); return; }
      const clinics = ((data ?? []) as any[]).map((r) => (Array.isArray(r.clinics) ? r.clinics[0] : r.clinics)).filter(Boolean);
      const ids = clinics.map((c: any) => c.id as string);
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const tally = (list: any[] | null) => {
        const m = new Map<string, number>();
        for (const r of list ?? []) m.set(r.clinic_id, (m.get(r.clinic_id) ?? 0) + 1);
        return m;
      };
      // News is extra: when it can't be read, the row shows the neighborhood.
      const [tea, posts] = ids.length === 0 ? [null, null] : await Promise.all([
        (supabase as any).from("clinic_reviews").select("clinic_id").in("clinic_id", ids).gte("created_at", since),
        (supabase as any).from("clinic_videos").select("clinic_id").in("clinic_id", ids).eq("is_active", true).eq("relationship", "official").gte("posted_at", since),
      ]);
      if (!alive) return;
      const teaBy = tally(tea?.data ?? null);
      const postsBy = tally(posts?.data ?? null);
      setRows(clinics.map((c: any) => ({ id: c.id, name: c.name, line: clinicNewsLine(teaBy.get(c.id) ?? 0, postsBy.get(c.id) ?? 0, c.neighborhood ?? null) })));
    })();
    return () => { alive = false; };
  }, [me]);

  return (
    <>
      <div style={{ margin: 16, padding: "14px 16px", borderRadius: 14, background: S.soft, fontSize: 14, lineHeight: 1.45 }}>
        <b>Only you can see this list.</b><br />Clinics see how many people follow them, never who.
      </div>
      {failed ? <Failed /> : !rows ? null : rows.length === 0 ? (
        <div style={{ padding: "0 16px" }}><Note>You don't follow any clinics yet. <Link to="/clinics" style={{ color: S.ink, fontWeight: 600 }}>See clinics</Link></Note></div>
      ) : rows.map((c) => (
        <div key={c.id} style={rowStyle}>
          {/* Clinics are square, people are round. */}
          <span aria-hidden style={{ width: 44, height: 44, borderRadius: 11, background: S.ink, color: S.bg, display: "grid", placeItems: "center", fontSize: 18, fontWeight: 700, flexShrink: 0 }}>{c.name.trim().charAt(0).toUpperCase()}</span>
          <Link to="/clinics/$id" params={{ id: c.id }} style={{ flex: 1, minWidth: 0, padding: "10px 0", color: S.ink, textDecoration: "none" }}>
            <span style={nameStyle}>{c.name}</span>
            {c.line && <span style={{ display: "block", fontSize: 13, color: S.muted, marginTop: 2 }}>{c.line}</span>}
          </Link>
          <FollowClinicButton me={me} clinicId={c.id} name={c.name} small />
        </div>
      ))}
    </>
  );
}
