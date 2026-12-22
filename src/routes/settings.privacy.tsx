import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { S, SettingsShell, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/privacy")({
  component: PrivacySettings,
  head: () => ({ meta: [{ title: "What's public · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// Describes what the app does today; it changes nothing by itself.
// treatment_logs.is_public (per item, new ones private), shelf_items.is_public (per item, "Hide from my public profile"),
// clinic_who_visited.is_public (ticked on each clinic review), gift_wishlist (always public: no switch, Chi 2026-12-20),
// Saved, Skin Chart and clinic_follows are owner-only; follower and following totals are public (follow_counts).
function PrivacySettings() {
  const { userId } = useSessionUser();
  return (
    <SettingsShell title="What's public" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "20px 16px", display: "grid", gap: 20 }}>
        <div style={{ fontSize: 14, lineHeight: 1.5 }}>Your profile shows your posts. These parts follow the rules below.</div>
        <Group label="Always private">
          <Card title="Clinics you follow" sub="Clinics see how many people follow them, never who." to="/follows" />
          <Card title="Saved" />
          <Card title="Skin Chart" />
        </Group>
        <Group label="You choose, one by one">
          <Card title="What I've done" sub="Each treatment has a switch. New ones start private." to="/skin-profile" />
          <Card title="My Shelf" sub="Tap an item, then Hide from my public profile." to="/skin-profile" />
          <Card title="Clinic visits" sub={'Chosen on each review: "Show my name on this clinic\'s page."'} />
        </Group>
        <Group label="Always shown">
          <Card title="Follower and following totals" sub="Only the numbers. The lists are yours to see." />
          <Card title="Gift Me" sub="It's a list for others to see." />
        </Group>
      </div>
    </SettingsShell>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted }}>{label}</div>
      {children}
    </div>
  );
}

function Card({ title, sub, to }: { title: string; sub?: string; to?: string }) {
  const inner = (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{title}</span>
        {sub && <span style={{ display: "block", fontSize: 12, color: S.muted, marginTop: 2, lineHeight: 1.4 }}>{sub}</span>}
      </span>
      {to && <ChevronRight size={16} color={S.muted} aria-hidden />}
    </>
  );
  const style = { display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "10px 14px", boxSizing: "border-box" as const, border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", color: S.ink, textDecoration: "none" };
  return to ? <Link to={to} style={{ ...style, minHeight: 56 }}>{inner}</Link> : <div style={style}>{inner}</div>;
}
