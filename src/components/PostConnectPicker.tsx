/* "Link to a look or tip" in the shared post form (stage 3b, 2026-12-16).
 *
 * An own post can connect to one Skintea page: a look page (recreating it, or guessing its products), a tip page,
 * or someone's own tip post (then the poster says how it worked). Searching reads post_pages and own tip posts;
 * a look page that does not exist yet can be named here and is created when the post is saved. Rules live in
 * src/lib/postPages.ts. */
import * as React from "react";
import { Link2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CAPTION, CARD_BORDER, ESPRESSO, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import {
  TRIED_RESULTS, canCreatePageName, cleanPageName, pageNameKey,
  type Connection, type LookIntent, type TriedResult,
} from "@/lib/postPages";

export type DraftConnection = Connection | { type: "new-look"; name: string };

const BORDER = "#E8DDD4";
const CHIP = (on: boolean): React.CSSProperties => ({
  minHeight: 44, padding: "0 14px", borderRadius: 999, fontSize: 13, fontFamily: SANS, cursor: "pointer",
  border: `1px solid ${on ? ESPRESSO : BORDER}`, background: on ? ESPRESSO : "#fff", color: on ? WARM_WHITE : ESPRESSO,
});

type PageHit = { id: string; kind: "look" | "tip"; name: string; source_url: string | null };
type TipHit = { id: string; title: string | null };

function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function connectionLabel(connection: DraftConnection): string {
  if (connection.type === "new-look") return `New look: ${connection.name}`;
  if (connection.type === "tip-post") return `Tip: ${connection.name}`;
  return `${connection.kind === "tip" ? "Tip" : "Look"}: ${connection.name}`;
}

export default function PostConnectPicker({
  connection, onConnection, intent, onIntent, result, onResult, hideIntent = false,
}: {
  connection: DraftConnection | null;
  onConnection: (connection: DraftConnection | null) => void;
  intent: LookIntent;
  onIntent: (intent: LookIntent) => void;
  /** Client work (A1): the post is the artist's own breakdown of the look, so "I tried it / Guessing" does not apply. */
  hideIntent?: boolean;
  result: TriedResult | null;
  onResult: (result: TriedResult | null) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [pages, setPages] = React.useState<PageHit[]>([]);
  const [tips, setTips] = React.useState<TipHit[]>([]);
  const [status, setStatus] = React.useState<"idle" | "loading" | "failed">("idle");

  React.useEffect(() => {
    const text = cleanPageName(query);
    if (!open || text.length < 2) { setPages([]); setTips([]); setStatus("idle"); return; }
    let alive = true;
    setStatus("loading");
    const timer = window.setTimeout(() => {
      void (async () => {
        const [pageRes, tipRes] = await Promise.all([
          supabase.from("post_pages").select("id, kind, name, source_url").ilike("name", likePattern(text)).order("created_at", { ascending: false }).limit(8),
          supabase.from("product_posts").select("id, title").eq("kind", "C5").ilike("title", likePattern(text)).order("created_at", { ascending: false }).limit(5),
        ]);
        if (!alive) return;
        if (pageRes.error || tipRes.error) { setStatus("failed"); return; }
        setPages((pageRes.data ?? []) as PageHit[]);
        setTips((tipRes.data ?? []) as TipHit[]);
        setStatus("idle");
      })();
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [open, query]);

  const text = cleanPageName(query);
  // "Create look" only when no look page made by name already has this name.
  const exists = pages.some((page) => page.kind === "look" && !page.source_url && pageNameKey(page.name) === pageNameKey(text));
  const canCreate = canCreatePageName(text) && !exists;
  const isTip = !!connection && (connection.type === "tip-post" || (connection.type === "page" && connection.kind === "tip"));
  const isLook = !!connection && !isTip;

  const panelRef = React.useRef<HTMLDivElement | null>(null);
  // The sheet's Post bar is fixed at the bottom: keep the search and its results in view.
  React.useEffect(() => {
    if (open) panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [open, pages.length, tips.length]);

  const pick = (next: DraftConnection) => { onConnection(next); setOpen(false); setQuery(""); };

  if (connection) {
    return (
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, border: CARD_BORDER, borderRadius: 10, padding: "4px 4px 4px 12px", background: "#fff" }}>
          <Link2 size={14} color={CAPTION} aria-hidden="true" />
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: ESPRESSO, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{connectionLabel(connection)}</span>
          <button type="button" aria-label="Remove the link to this page" onClick={() => { onConnection(null); onResult(null); }} style={{ width: 44, height: 44, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <X size={16} color={CAPTION} aria-hidden="true" />
          </button>
        </div>
        {isLook && !hideIntent && (
          <div role="group" aria-label="What is this post" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            <button type="button" aria-pressed={intent === "tried"} onClick={() => onIntent("tried")} style={CHIP(intent === "tried")}>I tried it</button>
            <button type="button" aria-pressed={intent === "guess"} onClick={() => onIntent("guess")} style={CHIP(intent === "guess")}>Guessing the products</button>
          </div>
        )}
        {isTip && (
          <div role="group" aria-label="How did it work" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {TRIED_RESULTS.map((choice) => (
              <button key={choice} type="button" aria-pressed={result === choice} onClick={() => onResult(result === choice ? null : choice)} style={CHIP(result === choice)}>{choice}</button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 44, marginBottom: 10, padding: 0, border: "none", background: "transparent", color: ESPRESSO, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
        <Link2 size={16} aria-hidden="true" />
        <span style={{ textAlign: "left" }}>
          Link to a look or tip
          {/* A guess is reached here, so say so (2026-12-20 audit). */}
          <span style={{ display: "block", fontSize: 12, fontWeight: 400, color: "#7a6a60" }}>Recreated a look, guessing its products, or tried a tip?</span>
        </span>
      </button>
    );
  }

  return (
    <div ref={panelRef} style={{ marginBottom: 14, border: CARD_BORDER, borderRadius: 12, background: "#fff", padding: 10, scrollMarginTop: 8 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Zendaya Met Gala 2026"
          aria-label="Search looks and tips"
          maxLength={120}
          style={{ flex: 1, minWidth: 0, minHeight: 44, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "0 10px", fontSize: 16, fontFamily: SANS, color: ESPRESSO }}
        />
        <button type="button" onClick={() => { setOpen(false); setQuery(""); }} style={{ minHeight: 44, padding: "0 8px", border: "none", background: "transparent", color: CAPTION, fontSize: 13, cursor: "pointer", fontFamily: SANS }}>Cancel</button>
      </div>
      {status === "failed" && <p style={{ margin: "8px 0 0", fontSize: 13, color: CAPTION }}>Couldn't search. Try again.</p>}
      {text.length >= 2 && (
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
          {/* First, right under the box, so the fixed Post bar never hides it. */}
          {canCreate && status !== "loading" && (
            <li>
              <button type="button" onClick={() => pick({ type: "new-look", name: text })} style={{ width: "100%", minHeight: 44, padding: "6px 4px", border: "none", borderBottom: CARD_BORDER, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: SANS, fontSize: 14, color: ESPRESSO, fontWeight: 500 }}>
                + Create look "{text}"
              </button>
            </li>
          )}
          {pages.map((page) => (
            <li key={page.id}>
              <button type="button" onClick={() => pick({ type: "page", pageId: page.id, kind: page.kind, name: page.name })} style={{ width: "100%", minHeight: 44, display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", border: "none", borderBottom: CARD_BORDER, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: SANS }}>
                <span style={{ fontSize: 11, color: CAPTION, textTransform: "uppercase", letterSpacing: "0.06em", width: 36, flexShrink: 0 }}>{page.kind === "tip" ? "Tip" : "Look"}</span>
                <span style={{ fontSize: 14, color: ESPRESSO, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{page.name}</span>
              </button>
            </li>
          ))}
          {tips.map((tip) => (
            <li key={tip.id}>
              <button type="button" onClick={() => pick({ type: "tip-post", postId: tip.id, name: tip.title?.trim() || "Untitled tip" })} style={{ width: "100%", minHeight: 44, display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", border: "none", borderBottom: CARD_BORDER, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: SANS }}>
                <span style={{ fontSize: 11, color: CAPTION, textTransform: "uppercase", letterSpacing: "0.06em", width: 36, flexShrink: 0 }}>Tip</span>
                <span style={{ fontSize: 14, color: ESPRESSO, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tip.title?.trim() || "Untitled tip"}</span>
              </button>
            </li>
          ))}
          {status === "loading" && <li style={{ padding: "8px 4px", fontSize: 13, color: CAPTION }}>Searching…</li>}
        </ul>
      )}
    </div>
  );
}
