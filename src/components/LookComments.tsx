/* Comments on a Look Tea post (2026-12-13). One level of replies; the database attaches a reply to a reply to
 * the top-level comment. Names and avatars come from the commenter's own profile; a commenter without a
 * username is shown without one, never with an invented name. The input is fixed to the bottom of the screen;
 * the post page has no bottom navigation bar, so it sits on the bottom edge. */
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { CAPTION, CARD_BORDER, CARD_WHITE, CRIMSON, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE, shortAgo } from "@/components/TalkPostCard";
import { profileHref } from "@/lib/talkAuthors";
import { replyParentId, threadComments, type LookComment } from "@/lib/lookSocial";

type Profile = { username: string | null; avatarUrl: string | null };
const COLS = "id, post_id, user_id, parent_id, content, created_at";
type Row = { id: string; post_id: string; user_id: string; parent_id: string | null; content: string; created_at: string };
const mapRow = (row: Row): LookComment => ({
  id: row.id, postId: row.post_id, userId: row.user_id, parentId: row.parent_id, content: row.content, createdAt: row.created_at,
});

const TEXT_BUTTON: React.CSSProperties = {
  minHeight: 44, minWidth: 44, padding: "0 6px", border: "none", background: "none", fontFamily: SANS,
  fontSize: 13, fontWeight: 500, cursor: "pointer",
};

export default function LookComments({
  postId, postOwnerId, userId, onCount,
}: {
  postId: string;
  postOwnerId: string;
  userId: string | null;
  onCount?: (count: number) => void;
}) {
  const [comments, setComments] = React.useState<LookComment[]>([]);
  const [profiles, setProfiles] = React.useState<Map<string, Profile>>(new Map());
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [text, setText] = React.useState("");
  const [replyTo, setReplyTo] = React.useState<LookComment | null>(null);
  const [posting, setPosting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const inputId = React.useId();

  const loadProfiles = React.useCallback(async (userIds: string[]) => {
    const ids = [...new Set(userIds)];
    if (!ids.length) return;
    const { data, error: readError } = await supabase.from("profiles").select("user_id, username, avatar_url").in("user_id", ids);
    if (readError) { console.error("comment authors read failed", readError); return; }
    setProfiles((prev) => {
      const next = new Map(prev);
      for (const row of data ?? []) next.set(row.user_id, { username: row.username?.trim() || null, avatarUrl: row.avatar_url ?? null });
      return next;
    });
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    setState("loading");
    setComments([]);
    void (async () => {
      const { data, error: readError } = await supabase.from("product_post_comments").select(COLS)
        .eq("post_id", postId).order("created_at").limit(500);
      if (cancelled) return;
      if (readError) { console.error("comments read failed", readError); setState("failed"); return; }
      const rows = ((data ?? []) as Row[]).map(mapRow);
      setComments(rows);
      setState("ready");
      void loadProfiles(rows.map((row) => row.userId));
    })();
    return () => { cancelled = true; };
  }, [postId, loadProfiles]);

  React.useEffect(() => {
    if (state === "ready") onCount?.(comments.length);
  }, [state, comments.length, onCount]);

  const threads = React.useMemo(() => threadComments(comments), [comments]);

  async function submit() {
    const content = text.trim();
    if (!userId || !content || posting) return;
    setPosting(true);
    setError(null);
    const { data, error: insertError } = await supabase.from("product_post_comments")
      .insert({ post_id: postId, user_id: userId, parent_id: replyTo ? replyParentId(replyTo) : null, content })
      .select(COLS).single();
    setPosting(false);
    if (insertError || !data) {
      setError(`Couldn't post your comment: ${insertError?.message ?? "nothing was saved"}`);
      return;
    }
    const row = mapRow(data as Row);
    setComments((prev) => [...prev, row]);
    setText("");
    setReplyTo(null);
    void loadProfiles([row.userId]);
  }

  async function remove(comment: LookComment) {
    if (!window.confirm(comment.parentId ? "Delete this reply?" : "Delete this comment and its replies?")) return;
    setError(null);
    const { error: deleteError, count } = await supabase.from("product_post_comments")
      .delete({ count: "exact" }).eq("id", comment.id);
    if (deleteError || count === 0) {
      setError(deleteError ? `Couldn't delete: ${deleteError.message}` : "Couldn't delete this comment.");
      return;
    }
    setComments((prev) => prev.filter((row) => row.id !== comment.id && row.parentId !== comment.id));
    if (replyTo && (replyTo.id === comment.id || replyTo.parentId === comment.id)) setReplyTo(null);
  }

  const renderComment = (comment: LookComment, isReply: boolean) => {
    const profile = profiles.get(comment.userId);
    const username = profile?.username ?? null;
    const canDelete = !!userId && (comment.userId === userId || postOwnerId === userId);
    const avatar = (
      <span style={{ width: 32, height: 32, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", border: CARD_BORDER, borderRadius: "50%", background: NEUTRAL_FILL, color: ESPRESSO, fontSize: 13, fontWeight: 500 }}>
        {profile?.avatarUrl
          ? <img src={profile.avatarUrl} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          : username ? username.charAt(0).toLowerCase() : null}
      </span>
    );
    return (
      <div key={comment.id} style={{ display: "flex", gap: 10, marginLeft: isReply ? 42 : 0, paddingTop: 12 }}>
        {username ? <a href={profileHref(username)} aria-label={`@${username}'s profile`} style={{ textDecoration: "none", flexShrink: 0 }}>{avatar}</a> : avatar}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 6, fontSize: 13 }}>
            {username
              ? <a href={profileHref(username)} style={{ color: ESPRESSO, fontWeight: 500, textDecoration: "none" }}>@{username}</a>
              : <span style={{ color: CAPTION }}>Member without a username</span>}
            <span style={{ color: CAPTION }}>{shortAgo(comment.createdAt)}</span>
          </div>
          <p style={{ margin: "2px 0 0", color: ESPRESSO, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{comment.content}</p>
          <div style={{ display: "flex", gap: 4, marginLeft: -6 }}>
            {userId && (
              <button type="button" onClick={() => { setReplyTo(comment); inputRef.current?.focus(); }} style={{ ...TEXT_BUTTON, color: ESPRESSO }}>
                Reply
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={() => void remove(comment)} style={{ ...TEXT_BUTTON, color: CRIMSON }}>
                Delete
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const replyName = replyTo ? profiles.get(replyTo.userId)?.username ?? null : null;

  const canSend = !!text.trim() && !posting;

  return (
    <>
      {/* The list starts straight under the post; the input is fixed to the bottom of the screen. */}
      <section id="comments" aria-label="Comments" style={{ marginTop: 16, scrollMarginTop: 64, fontFamily: SANS }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, margin: 0 }}>
          Comments{state === "ready" && comments.length > 0 ? ` (${comments.length})` : ""}
        </h2>
        {state === "loading" && <p style={{ margin: "10px 0 0", fontSize: 13, color: CAPTION }}>Loading comments…</p>}
        {state === "failed" && <p style={{ margin: "10px 0 0", fontSize: 13, color: CAPTION }}>Couldn't load comments. Reload to try again.</p>}
        {state === "ready" && threads.length === 0 && <p style={{ margin: "10px 0 0", fontSize: 13, color: CAPTION }}>No comments yet.</p>}
        {threads.map((thread, index) => (
          <div key={thread.comment.id} style={{ borderTop: index === 0 ? "none" : CARD_BORDER, marginTop: index === 0 ? 0 : 8 }}>
            {renderComment(thread.comment, false)}
            {thread.replies.map((reply) => renderComment(reply, true))}
          </div>
        ))}
      </section>

      <div
        style={{
          position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30, background: CARD_WHITE, borderTop: CARD_BORDER,
          paddingBottom: "env(safe-area-inset-bottom)", fontFamily: SANS,
        }}
      >
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "8px 12px" }}>
          {error && <p role="alert" style={{ margin: "0 0 6px", fontSize: 13, color: CRIMSON }}>{error}</p>}
          {userId ? (
            <>
              {replyTo && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13, color: CAPTION }}>
                  <span>{replyName ? `Replying to @${replyName}` : "Replying to a comment"}</span>
                  <button type="button" onClick={() => setReplyTo(null)} style={{ ...TEXT_BUTTON, color: ESPRESSO }}>Cancel</button>
                </div>
              )}
              <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                <label htmlFor={inputId} style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
                  {replyTo ? "Write a reply" : "Write a comment"}
                </label>
                <textarea
                  id={inputId}
                  ref={inputRef}
                  value={text}
                  maxLength={1000}
                  rows={1}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={replyTo ? "Write a reply" : "Write a comment"}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, boxSizing: "border-box", border: CARD_BORDER, borderRadius: 22, background: WARM_WHITE, color: ESPRESSO, padding: "10px 14px", fontFamily: SANS, fontSize: 16, lineHeight: 1.4, resize: "none", outline: "none" }}
                />
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!canSend}
                  aria-label={replyTo ? "Post reply" : "Post comment"}
                  style={{ flexShrink: 0, minHeight: 44, padding: "0 16px", border: "none", borderRadius: 999, background: "transparent", color: canSend ? CRIMSON : CAPTION, fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: canSend ? "pointer" : "not-allowed", opacity: canSend ? 1 : 0.6 }}
                >
                  {posting ? "Posting…" : "Post"}
                </button>
              </div>
            </>
          ) : (
            <Link to="/login" style={{ display: "flex", alignItems: "center", minHeight: 44, color: ESPRESSO, fontSize: 13, fontWeight: 500 }}>
              Sign in to comment
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
