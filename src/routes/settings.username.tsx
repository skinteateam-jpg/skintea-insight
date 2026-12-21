import { createFileRoute } from "@tanstack/react-router";
import { Note, S, SettingsShell, UsernameSetter, useOwnSettings, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/username")({
  component: UsernameSettings,
  head: () => ({ meta: [{ title: "Username · Skintea" }, { name: "robots", content: "noindex" }] }),
});

function UsernameSettings() {
  const { userId } = useSessionUser();
  const { row, setRow, error } = useOwnSettings(userId);
  return (
    <SettingsShell title="Username" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "24px 16px", display: "grid", gap: 12 }}>
        {error && <Note>Couldn't load your username. Try again.</Note>}
        {row && row.username && (
          <>
            <label htmlFor="own-username" style={{ fontSize: 13, fontWeight: 700 }}>Your username</label>
            <input id="own-username" value={`@${row.username}`} readOnly
              style={{ minHeight: 48, boxSizing: "border-box", padding: "0 14px", border: `1px solid ${S.line}`, borderRadius: 10, background: S.soft, color: S.ink, fontFamily: S.font, fontSize: 16 }} />
            <Note>Your public profile lives at getskintea.com/profile/{row.username}. Usernames can't be changed yet.</Note>
          </>
        )}
        {row && !row.username && userId && (
          <>
            <UsernameSetter userId={userId} onSaved={(name) => setRow({ ...row, username: name })} />
            <Note>This is the name your posts show. Your public profile will live at getskintea.com/profile/your-username.</Note>
          </>
        )}
      </div>
    </SettingsShell>
  );
}
