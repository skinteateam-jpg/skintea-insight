import { BORDER, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";

/** A real look's title, never an invented image, when its cover photo is absent. */
export default function LookTextTile({ title, fontSize = 13, heading = false, label = null }: { title: string | null; fontSize?: number; heading?: boolean; label?: string | null }) {
  const Title = heading ? "h2" : "span";
  return (
    <div style={{ width: "100%", height: "100%", minWidth: 0, boxSizing: "border-box", background: WARM_WHITE, border: `1px solid ${BORDER}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: heading ? 24 : 8, fontFamily: SANS }}>
      {/* The same label as the grid tile (Question / Review / Routine / Tip / Spill), on the post page too. */}
      {label && <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "#A8001C" }}>{label}</span>}
      <Title style={{ margin: 0, color: ESPRESSO, fontFamily: "Georgia, serif", fontSize, fontWeight: 500, textAlign: "center", lineHeight: 1.4, overflowWrap: "anywhere" }}>{title}</Title>
    </div>
  );
}
