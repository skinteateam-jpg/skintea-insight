import { BORDER, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";

/** A real look's title, never an invented image, when its cover photo is absent. */
export default function LookTextTile({ title, fontSize = 13, heading = false }: { title: string | null; fontSize?: number; heading?: boolean }) {
  const Title = heading ? "h2" : "span";
  return (
    <div style={{ width: "100%", height: "100%", minWidth: 0, boxSizing: "border-box", background: WARM_WHITE, border: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "center", padding: heading ? 24 : 8, fontFamily: SANS }}>
      <Title style={{ margin: 0, color: ESPRESSO, fontFamily: "Georgia, serif", fontSize, fontWeight: 500, textAlign: "center", lineHeight: 1.4, overflowWrap: "anywhere" }}>{title}</Title>
    </div>
  );
}
