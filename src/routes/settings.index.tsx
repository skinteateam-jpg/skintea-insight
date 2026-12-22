import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { RowGroup, S, SectionLabel, SettingsRow, SettingsShell, useOwnSettings, useOwnSkinTypeLabel, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/")({
  component: SettingsPage,
  head: () => ({ meta: [{ title: "Settings · Skintea" }, { name: "robots", content: "noindex" }] }),
});

function SettingsPage() {
  const { userId } = useSessionUser();
  const { row } = useOwnSettings(userId);
  const skinLabel = useOwnSkinTypeLabel(row?.skin_type);
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  async function signOut() {
    setSigningOut(true);
    setSignOutError(null);
    const { error } = await supabase.auth.signOut();
    if (error) { setSigningOut(false); setSignOutError(`Could not sign out: ${error.message}`); return; }
    navigate({ to: "/" }).catch(() => {});
  }

  // Values on the right only once the row has loaded; nothing is guessed while it loads.
  const username = row ? (row.username ? `@${row.username}` : "Not set") : null;
  const skin = row ? (skinLabel ?? "Not set") : null;
  const pro = row ? (row.is_makeup_pro ? "On" : "Off") : null;

  return (
    <SettingsShell title="Settings" back={{ to: "/skin-profile", label: "Back to your profile" }} userId={userId}>
      <SectionLabel>Your account</SectionLabel>
      <RowGroup>
        <SettingsRow to="/settings/photo" label="Profile photo" />
        <SettingsRow to="/settings/username" label="Username" value={username} />
        <SettingsRow to="/settings/skin-type" label="Skin type" value={skin} />
        <SettingsRow to="/settings/login" label="Email and password" />
      </RowGroup>

      <SectionLabel>Founding Members</SectionLabel>
      <RowGroup>
        <SettingsRow to="/settings/invite" label="Invite friends" />
      </RowGroup>

      <SectionLabel>Privacy</SectionLabel>
      <RowGroup>
        <SettingsRow to="/settings/privacy" label="What's public on your profile" />
        <SettingsRow to="/settings/blocked" label="Blocked accounts" />
      </RowGroup>

      <SectionLabel>For makeup artists</SectionLabel>
      <RowGroup>
        <SettingsRow to="/settings/makeup" label="I do makeup professionally" value={pro} />
      </RowGroup>

      <SectionLabel>About</SectionLabel>
      <RowGroup>
        <SettingsRow to="/settings/help" label="Help and feedback" />
        <SettingsRow to="/privacy" label="Privacy policy" />
      </RowGroup>

      <div style={{ padding: "32px 16px 0" }}>
        <button type="button" onClick={() => void signOut()} disabled={signingOut}
          style={{ width: "100%", minHeight: 48, borderRadius: 10, border: `1px solid ${S.line}`, background: "#fff", color: S.ink, fontFamily: S.font, fontSize: 15, fontWeight: 600, cursor: signingOut ? "default" : "pointer" }}>
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
        {signOutError && <div role="alert" style={{ fontSize: 13, color: S.accent, marginTop: 8 }}>{signOutError}</div>}
        <Link to="/settings/delete" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, marginTop: 16, fontSize: 14, fontWeight: 600, color: S.accent, textDecoration: "none" }}>
          Delete account
        </Link>
      </div>
    </SettingsShell>
  );
}
