import { createFileRoute, Link } from "@tanstack/react-router";
import { Note, S, SettingsShell, useOwnSettings, useOwnSkinTypeLabel, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/skin-type")({
  component: SkinTypeSettings,
  head: () => ({ meta: [{ title: "Skin type · Skintea" }, { name: "robots", content: "noindex" }] }),
});

function SkinTypeSettings() {
  const { userId } = useSessionUser();
  const { row, error } = useOwnSettings(userId);
  const label = useOwnSkinTypeLabel(row?.skin_type);
  return (
    <SettingsShell title="Skin type" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "24px 16px", display: "grid", gap: 16 }}>
        {error && <Note>Couldn't load your skin type. Try again.</Note>}
        {row && (
          <>
            <div style={{ padding: 16, border: `1px solid ${S.line}`, borderRadius: 12, background: "#fff" }}>
              <div style={{ fontSize: 13, color: S.muted }}>Your skin type</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{label ?? "Not set"}</div>
              <div style={{ fontSize: 13, color: S.muted, marginTop: 8, lineHeight: 1.5 }}>
                {label ? "From your skin quiz. Reviews from people with your skin type show first." : "Take the skin quiz to see reviews from people with your skin type first."}
              </div>
            </div>
            <Link to="/quiz" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, borderRadius: 10, background: S.accent, color: S.bg, fontSize: 15, fontWeight: 700, textDecoration: "none" }}>
              {label ? "Retake the skin quiz" : "Take the skin quiz"}
            </Link>
          </>
        )}
      </div>
    </SettingsShell>
  );
}
