/* Comments on a Look Tea post (2026-12-13). One level of replies; the database attaches a reply to a reply to
 * the top-level comment. Names and avatars come from the commenter's own profile; a commenter without a
 * username is shown without one, never with an invented name. The input is fixed to the bottom of the screen;
 * the post page has no bottom navigation bar, so it sits on the bottom edge. */
import { isBlockedError, useBlockedIds } from "@/lib/blocks";
import { isInviteOnlyError } from "@/lib/invites";
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { CAPTION, CARD_BORDER, CARD_WHITE, CRIMSON, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE, shortAgo } from "@/components/TalkPostCard";
import { profileHref } from "@/lib/talkAuthors";
import { replyParentId, threadComments, type LookComment } from "@/lib/lookSocial";
import { Flame, X } from "lucide-react";
import { LOOK_VERDICTS } from "@/lib/lookVerdicts";
import { isLookCatalogProduct } from "@/lib/lookSlots";
import { cleanProductQuery, mentionedLabel, mostMentioned } from "@/lib/postAnswers";
import { logPostAction } from "@/lib/postViewLog";

type Profile = { username: string | null; avatarUrl: string | null };
const COLS = "id, post_id, user_id, parent_id, content, created_at, product_id, verdict, products!product_id(id, name, brand, image_url)";
type ProductLite = { id: string; name: string | null; brand: string | null; image_url: string | null };
type Row = {
  id: string; post_id: string; user_id: string; parent_id: string | null; content: string; created_at: string;
  product_id?: string | null; verdict?: string | null; products?: ProductLite | ProductLite[] | null;
};
const mapRow = (row: Row): LookComment => ({
  id: row.id, postId: row.post_id, userId: row.user_id, parentId: row.parent_id, content: row.content, createdAt: row.created_at,
  productId: row.product_id ?? null, verdict: row.verdict ?? null,
});
const productOf = (row: Row): ProductLite | null => (Array.isArray(row.products) ? row.products[0] : row.products) ?? null;
const productName = (product: ProductLite | null | undefined) => product ? `${product.brand ? `${product.brand} ` : ""}${product.name ?? "Product"}` : "Product";

const TEXT_BUTTON: React.CSSProperties = {
  minHeight: 44, minWidth: 44, padding: "0 6px", border: "none", background: "none", fontFamily: SANS,
  fontSize: 13, fontWeight: 500, cursor: "pointer",
};

export default function LookComments({
  postId, postOwnerId, userId, onCount, isQuestion = false,
}: {
  postId: string;
  postOwnerId: string;
  userId: string | null;
  onCount?: (count: number) => void;
  /** Stage 5: a question post (kind D1). Comments are "Answers", an answer may carry a product and a rating, and answers get fires. */
  isQuestion?: boolean;
}) {
  const [products, setProducts] = React.useState<Map<string, ProductLite>>(new Map());
  // The answer's product and rating (top-level answers on a question only).
  const [answerProduct, setAnswerProduct] = React.useState<ProductLite | null>(null);
  const [answerVerdict, setAnswerVerdict] = React.useState<string | null>(null);
  const [productSearch, setProductSearch] = React.useState<string | null>(null);
  const [productHits, setProductHits] = React.useState<ProductLite[]>([]);
  const [searchFailed, setSearchFailed] = React.useState(false);
  // Fires on answers: public totals and the reader's own.
  const [fireCounts, setFireCounts] = React.useState<Map<string, number>>(new Map());
  const [myFires, setMyFires] = React.useState<Set<string>>(new Set());
  const firing = React.useRef(new Set<string>());
  const [allComments, setComments] = React.useState<LookComment[]>([]);
  // Blocks (2026-12-21): comments and answers by people the reader blocked, and replies under them, are not shown.
  const blocked = useBlockedIds(userId);
  const comments = React.useMemo(() => {
    if (blocked.size === 0) return allComments;
    const gone = new Set(allComments.filter((c) => blocked.has(c.userId)).map((c) => c.id));
    return allComments.filter((c) => !gone.has(c.id) && !(c.parentId && gone.has(c.parentId)));
  }, [allComments, blocked]);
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
      const raw = (data ?? []) as Row[];
      const rows = raw.map(mapRow);
      setProducts(new Map(raw.map(productOf).filter((product): product is ProductLite => !!product).map((product) => [product.id, product])));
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
  const mentioned = React.useMemo(() => (isQuestion ? mostMentioned(comments.map((row) => ({ productId: row.productId ?? null, verdict: row.verdict ?? null, parentId: row.parentId }))) : []), [comments, isQuestion]);

  // Fire totals for the answers on screen, and which of them the reader fired.
  const answerIds = React.useMemo(() => (isQuestion ? comments.filter((row) => !row.parentId).map((row) => row.id).sort().join(",") : ""), [comments, isQuestion]);
  React.useEffect(() => {
    let alive = true;
    if (!answerIds) { setFireCounts(new Map()); setMyFires(new Set()); return; }
    const ids = answerIds.split(",");
    void (async () => {
      const [counts, mine] = await Promise.all([
        (supabase as any).rpc("answer_fire_counts", { p_comment_ids: ids }),
        userId ? (supabase as any).from("product_post_comment_fires").select("comment_id").eq("user_id", userId).in("comment_id", ids) : Promise.resolve({ data: [] }),
      ]);
      if (!alive) return;
      if (!counts.error) setFireCounts(new Map(((counts.data ?? []) as { comment_id: string; fire_count: number }[]).map((row) => [row.comment_id, row.fire_count])));
      if (!mine.error) setMyFires(new Set(((mine.data ?? []) as { comment_id: string }[]).map((row) => row.comment_id)));
    })();
    return () => { alive = false; };
  }, [answerIds, userId]);

  async function toggleFire(commentId: string) {
    if (!userId || firing.current.has(commentId)) return;
    firing.current.add(commentId);
    const had = myFires.has(commentId);
    const bump = (delta: number) => setFireCounts((prev) => new Map(prev).set(commentId, Math.max(0, (prev.get(commentId) ?? 0) + delta)));
    setMyFires((prev) => { const next = new Set(prev); if (had) next.delete(commentId); else next.add(commentId); return next; });
    bump(had ? -1 : 1);
    const { error: fireError } = had
      ? await (supabase as any).from("product_post_comment_fires").delete().eq("comment_id", commentId).eq("user_id", userId)
      : await (supabase as any).from("product_post_comment_fires").insert({ comment_id: commentId, user_id: userId });
    firing.current.delete(commentId);
    if (fireError) {
      setMyFires((prev) => { const next = new Set(prev); if (had) next.add(commentId); else next.delete(commentId); return next; });
      bump(had ? 1 : -1);
    }
  }

  // Product search for an answer: a short list from the catalog by name or brand.
  React.useEffect(() => {
    const term = cleanProductQuery(productSearch ?? "");
    if (productSearch === null || term.length < 2) { setProductHits([]); return; }
    let alive = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        // Beauty products only, the same rule as Add products (no clothes, bags or accessories).
        const { data, error: searchError } = await supabase.from("products").select("id, name, brand, image_url, category, subcategory")
          .eq("is_active", true).or(`name.ilike.%${term}%,brand.ilike.%${term}%`).limit(60);
        if (!alive) return;
        setProductHits(((data ?? []) as (ProductLite & { category: string | null; subcategory: string | null })[])
          .filter((row) => isLookCatalogProduct(row.category, row.subcategory)).slice(0, 6));
        setSearchFailed(!!searchError);
      })();
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [productSearch]);

  async function submit() {
    const content = text.trim();
    if (!userId || !content || posting) return;
    setPosting(true);
    setError(null);
    // Only an answer (not a reply) on a question carries a product; its rating is optional. Never a My Shelf row.
    const withProduct = isQuestion && !replyTo && answerProduct;
    const { data, error: insertError } = await (supabase as any).from("product_post_comments")
      .insert({
        post_id: postId, user_id: userId, parent_id: replyTo ? replyParentId(replyTo) : null, content,
        product_id: withProduct ? answerProduct.id : null, verdict: withProduct ? answerVerdict : null,
      })
      .select(COLS).single();
    setPosting(false);
    if (insertError || !data) {
      setError(isBlockedError(insertError) ? "You can't comment here." : isInviteOnlyError(insertError) ? "Rating a product in an answer is for Founding Members. You can still answer without a rating." : `Couldn't post your ${isQuestion ? "answer" : "comment"}: ${insertError?.message ?? "nothing was saved"}`);
      return;
    }
    logPostAction(userId, postId, "comment");
    const row = mapRow(data as Row);
    const product = productOf(data as Row);
    if (product) setProducts((prev) => new Map(prev).set(product.id, product));
    setComments((prev) => [...prev, row]);
    setText("");
    setAnswerProduct(null);
    setAnswerVerdict(null);
    setProductSearch(null);
    setReplyTo(null);
    void loadProfiles([row.userId]);
  }

  async function remove(comment: LookComment) {
    if (!window.confirm(comment.parentId ? "Delete this reply?" : isQuestion ? "Delete this answer and its replies?" : "Delete this comment and its replies?")) return;
    setError(null);
    const { error: deleteError, count } = await supabase.from("product_post_comments")
      .delete({ count: "exact" }).eq("id", comment.id);
    if (deleteError || count === 0) {
      setError(deleteError ? `Couldn't delete: ${deleteError.message}` : (isQuestion && !comment.parentId ? "Couldn't delete this answer." : "Couldn't delete this comment."));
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
          {comment.productId && (
            <a href={`/product-detail/${comment.productId}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, marginTop: 2, color: ESPRESSO, fontSize: 13, textDecoration: "none" }}>
              <span style={{ fontWeight: 500 }}>{productName(products.get(comment.productId))}</span>
              {comment.verdict && <span style={{ border: CARD_BORDER, borderRadius: 999, padding: "1px 8px", fontSize: 12, color: CAPTION }}>{comment.verdict}</span>}
            </a>
          )}
          <div style={{ display: "flex", gap: 4, marginLeft: -6 }}>
            {isQuestion && !isReply && (
              <button type="button" aria-pressed={myFires.has(comment.id)} aria-label={`Fire this answer${fireCounts.has(comment.id) ? `, ${fireCounts.get(comment.id)} fires` : ""}`}
                onClick={() => (userId ? void toggleFire(comment.id) : undefined)} disabled={!userId}
                style={{ ...TEXT_BUTTON, display: "inline-flex", alignItems: "center", gap: 4, color: myFires.has(comment.id) ? CRIMSON : CAPTION, cursor: userId ? "pointer" : "default" }}>
                <Flame size={16} fill={myFires.has(comment.id) ? CRIMSON : "none"} aria-hidden="true" />
                {fireCounts.has(comment.id) ? fireCounts.get(comment.id) : ""}
              </button>
            )}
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
      <section id="comments" aria-label={isQuestion ? "Answers" : "Comments"} style={{ marginTop: 16, scrollMarginTop: 64, fontFamily: SANS }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, margin: 0 }}>
          {isQuestion ? "Answers" : "Comments"}{state === "ready" && comments.length > 0 ? ` (${comments.length})` : ""}
        </h2>
        {mentioned.length > 0 && (
          <div aria-label="Most mentioned in answers" role="group" style={{ marginTop: 10, border: CARD_BORDER, borderRadius: 12, background: CARD_WHITE, padding: "8px 12px" }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: CAPTION, marginBottom: 2 }}>Most mentioned in answers</div>
            {mentioned.slice(0, 5).map((row) => (
              <a key={row.productId} href={`/product-detail/${row.productId}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 44, color: ESPRESSO, textDecoration: "none", fontSize: 14, borderTop: CARD_BORDER }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{productName(products.get(row.productId))}</span>
                <span style={{ flexShrink: 0, fontSize: 12, color: CAPTION }}>{mentionedLabel(row)}</span>
              </a>
            ))}
          </div>
        )}
        {state === "loading" && <p style={{ margin: "10px 0 0", fontSize: 13, color: CAPTION }}>{isQuestion ? "Loading answers…" : "Loading comments…"}</p>}
        {state === "failed" && <p style={{ margin: "10px 0 0", fontSize: 13, color: CAPTION }}>Couldn't load {isQuestion ? "answers" : "comments"}. Reload to try again.</p>}
        {state === "ready" && threads.length === 0 && <p style={{ margin: "10px 0 0", fontSize: 13, color: CAPTION }}>{isQuestion ? "No answers yet." : "No comments yet."}</p>}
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
                  <span>{replyName ? `Replying to @${replyName}` : (isQuestion ? "Replying to an answer" : "Replying to a comment")}</span>
                  <button type="button" onClick={() => setReplyTo(null)} style={{ ...TEXT_BUTTON, color: ESPRESSO }}>Cancel</button>
                </div>
              )}
              {isQuestion && !replyTo && (
                <div style={{ marginBottom: 6 }}>
                  {answerProduct ? (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: ESPRESSO }}>
                        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{productName(answerProduct)}</span>
                        <button type="button" aria-label="Remove the product from your answer" onClick={() => { setAnswerProduct(null); setAnswerVerdict(null); }} style={{ ...TEXT_BUTTON, display: "flex", alignItems: "center", justifyContent: "center" }}><X size={16} color={CAPTION} aria-hidden="true" /></button>
                      </div>
                      <div role="group" aria-label="Your rating, if you used it" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {LOOK_VERDICTS.map((verdict) => (
                          <button key={verdict} type="button" aria-pressed={answerVerdict === verdict} onClick={() => setAnswerVerdict((current) => current === verdict ? null : verdict)}
                            style={{ flexShrink: 0, minHeight: 44, padding: "0 10px", borderRadius: 999, fontSize: 12, fontFamily: SANS, cursor: "pointer", border: CARD_BORDER, background: answerVerdict === verdict ? ESPRESSO : CARD_WHITE, color: answerVerdict === verdict ? WARM_WHITE : ESPRESSO }}>
                            {verdict}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : productSearch === null ? (
                    <button type="button" onClick={() => setProductSearch("")} style={{ ...TEXT_BUTTON, padding: 0, color: ESPRESSO }}>+ Add a product</button>
                  ) : (
                    <div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input autoFocus value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search a product or brand" aria-label="Search a product or brand"
                          style={{ flex: 1, minWidth: 0, minHeight: 44, border: CARD_BORDER, borderRadius: 10, padding: "0 10px", fontSize: 16, fontFamily: SANS, color: ESPRESSO, background: WARM_WHITE }} />
                        <button type="button" onClick={() => setProductSearch(null)} style={{ ...TEXT_BUTTON, color: CAPTION }}>Cancel</button>
                      </div>
                      {searchFailed && <p role="alert" style={{ margin: "6px 0 0", fontSize: 13, color: CRIMSON }}>Couldn't search. Try again.</p>}
                      {productHits.map((hit) => (
                        <button key={hit.id} type="button" onClick={() => { setAnswerProduct(hit); setProductSearch(null); }}
                          style={{ display: "block", width: "100%", minHeight: 44, textAlign: "left", border: "none", borderBottom: CARD_BORDER, background: "transparent", fontFamily: SANS, fontSize: 14, color: ESPRESSO, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {productName(hit)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                <label htmlFor={inputId} style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
                  {replyTo ? "Write a reply" : isQuestion ? "Write an answer" : "Write a comment"}
                </label>
                <textarea
                  id={inputId}
                  ref={inputRef}
                  value={text}
                  maxLength={1000}
                  rows={1}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={replyTo ? "Write a reply" : isQuestion ? "Write an answer" : "Write a comment"}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, boxSizing: "border-box", border: CARD_BORDER, borderRadius: 22, background: WARM_WHITE, color: ESPRESSO, padding: "10px 14px", fontFamily: SANS, fontSize: 16, lineHeight: 1.4, resize: "none", outline: "none" }}
                />
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!canSend}
                  aria-label={replyTo ? "Post reply" : isQuestion ? "Post answer" : "Post comment"}
                  style={{ flexShrink: 0, minHeight: 44, padding: "0 16px", border: "none", borderRadius: 999, background: "transparent", color: canSend ? CRIMSON : CAPTION, fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: canSend ? "pointer" : "not-allowed", opacity: canSend ? 1 : 0.6 }}
                >
                  {posting ? "Posting…" : "Post"}
                </button>
              </div>
            </>
          ) : (
            <Link to="/login" style={{ display: "flex", alignItems: "center", minHeight: 44, color: ESPRESSO, fontSize: 13, fontWeight: 500 }}>
              {isQuestion ? "Sign in to answer" : "Sign in to comment"}
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
