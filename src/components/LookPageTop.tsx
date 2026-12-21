/* The top of a look page (stage 9, 2026-12-19): person and occasion, the original, source line with View original,
 * team credits, Added by with the adder's line, Save look and I tried this, then the products step by step.
 * Rules: src/lib/lookPage.ts. Shop all and Cheaper ways are not built (Chi, 2026-12-18). */
import { readAllPages } from "@/lib/pagedRead";
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CAPTION, CARD_BORDER, CRIMSON, ESPRESSO, WARM_WHITE } from "@/components/TalkPostCard";
import { LookLinkVideo } from "@/components/LookLinkMedia";
import { coverUrl, postMediaLayout } from "@/lib/postMedia";
import { isCountedVerdict } from "@/lib/lookVerdicts";
import {
  addedByNote, countReviewsByProduct, creditLines, pageProductSteps, pageSourceLine, reviewCountLabel, seeAllLooksLabel, showAddGuess,
  type PageItem, type PageStep,
} from "@/lib/lookPage";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export type LookTopPost = {
  id: string; kind: string | null; username: string | null; body: string | null; created_at: string;
  link_url: string | null; link_platform: string | null; link_owner: string | null; link_author: string | null; link_title: string | null;
  link_cover_path: string | null; link_status: string | null; credits: unknown;
  photo_urls?: string[] | null;
};
export type LookTopPage = { id: string; name: string; source_url: string | null; occasion: string | null; person: { name: string; slug: string } | null };

type Product = { id: string; name: string; brand: string | null; image_url: string | null; category: string | null; subcategory: string | null };
type Item = PageItem & { product: Product | null };

/** Owned means the same product in the same shade (a second shade is not on the shelf yet). */
const ownedKey = (productId: string, shade: string | null) => `${productId}|${(shade ?? "").trim().toLowerCase()}`;
/** A shelf row with no shade (added from the product page) owns the product in any shade, so it is not added twice. */
const anyShadeKey = (productId: string) => `${productId}|*`;

const pill = (filled: boolean): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 18px", borderRadius: 999, fontSize: 14, fontWeight: 500, textDecoration: "none", cursor: "pointer",
  background: filled ? CRIMSON : "transparent", color: filled ? WARM_WHITE : ESPRESSO, border: filled ? "none" : `1px solid ${ESPRESSO}`,
});

export default function LookPageTop({ page, posts }: { page: LookTopPage; posts: LookTopPost[] }) {
  const [userId, setUserId] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<boolean | null>(null);
  const [items, setItems] = React.useState<Item[] | null>(null);
  const [itemsFailed, setItemsFailed] = React.useState(false);
  const [countsFailed, setCountsFailed] = React.useState(false);
  const [reviews, setReviews] = React.useState<Map<string, number>>(new Map());
  const [owned, setOwned] = React.useState<Set<string>>(new Set());
  const [open, setOpen] = React.useState<Set<string>>(new Set());

  // Breakdowns (someone else's link with the list), newest first; the first one is the page's original.
  const breakdowns = React.useMemo(() => posts.filter((post) => post.kind === "quote" || post.kind === "A1").sort((a, b) => b.created_at.localeCompare(a.created_at)), [posts]);
  const guesses = React.useMemo(() => posts.filter((post) => post.kind === "A2"), [posts]);
  const original = breakdowns.find((post) => post.link_url) ?? null;
  const artistPhoto = breakdowns.find((post) => post.kind === "A1" && (post.photo_urls ?? []).some(Boolean))?.photo_urls?.find(Boolean) ?? null;
  // Added by: whoever first brought the list (the oldest breakdown).
  const adder = breakdowns.length ? breakdowns[breakdowns.length - 1] : null;
  const listIds = React.useMemo(() => [...breakdowns, ...guesses].map((post) => post.id), [breakdowns, guesses]);

  React.useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }: { data: any }) => {
      if (!alive) return;
      const id = data.session?.user.id ?? null;
      setUserId(id);
      if (!id) { setSaved(false); return; }
      void (supabase as any).from("saved_looks").select("page_id").eq("user_id", id).eq("page_id", page.id).maybeSingle()
        // If the saved state can't be read, the button still works (saving twice is treated as saved).
        .then((res: any) => { if (alive) setSaved(res.error ? false : !!res.data); });
    });
    return () => { alive = false; };
  }, [page.id]);

  React.useEffect(() => {
    let alive = true;
    if (!listIds.length) { setItems([]); return; }
    void (async () => {
      // Read in pages: one request returns at most 1,000 rows.
      const res = await readAllPages<any>((from, to) => (supabase as any).from("product_post_items")
        .select("post_id, position, slot, product_id, free_name, shade, is_pr, products!product_id(id, name, brand, image_url, category, subcategory)")
        .in("post_id", listIds).order("post_id").order("position").range(from, to)).then((r) => ({ data: r.rows, error: r.error }));
      if (!alive) return;
      if (res.error) { setItems([]); setItemsFailed(true); return; }
      setItemsFailed(false);
      const kindOf = new Map(posts.map((post) => [post.id, post.kind]));
      const rows: Item[] = ((res.data ?? []) as any[]).map((row) => {
        const product = (Array.isArray(row.products) ? row.products[0] : row.products) ?? null;
        return {
          postId: row.post_id, postKind: kindOf.get(row.post_id) ?? null, position: row.position, slot: row.slot, productId: row.product_id,
          freeName: row.free_name, shade: row.shade, isPr: !!row.is_pr, product, products: product ? { subcategory: product.subcategory } : null,
        };
      });
      setItems(rows);
      const ids = [...new Set(rows.map((row) => row.productId).filter((id): id is string => !!id))];
      if (!ids.length) return;
      const [rated, answers] = await Promise.all([
        readAllPages<any>((from, to) => (supabase as any).from("product_post_items").select("product_id, post_id, position, verdict, product_posts!inner(hidden_at)")
          .in("product_id", ids).not("verdict", "is", null).is("product_posts.hidden_at", null).order("post_id").order("position").range(from, to)).then((r) => ({ data: r.rows, error: r.error })),
        readAllPages<any>((from, to) => (supabase as any).from("product_post_comments").select("id, product_id, verdict, product_posts!inner(kind, hidden_at)")
          .in("product_id", ids).is("parent_id", null).not("verdict", "is", null).is("product_posts.hidden_at", null).eq("product_posts.kind", "D1").order("id").range(from, to)).then((r) => ({ data: r.rows, error: r.error })),
      ]);
      if (!alive) return;
      if (rated.error || answers.error) { setCountsFailed(true); return; }
      setCountsFailed(false);
      setReviews(countReviewsByProduct(
        ((rated.data ?? []) as any[]).map((row) => ({ productId: row.product_id, postId: row.post_id, verdict: row.verdict })),
        ((answers.data ?? []) as any[]).map((row) => ({ productId: row.product_id, answerId: row.id, verdict: row.verdict })),
        isCountedVerdict,
      ));
    })();
    return () => { alive = false; };
  }, [listIds, posts]);

  React.useEffect(() => {
    let alive = true;
    if (!userId) { setOwned(new Set()); return; }
    void supabase.from("shelf_items").select("product_id, shade").eq("user_id", userId).not("product_id", "is", null).then(({ data }: { data: any }) => {
      if (alive) setOwned(new Set(((data ?? []) as { product_id: string | null; shade: string | null }[]).flatMap((row) => row.shade?.trim() ? [ownedKey(row.product_id!, row.shade)] : [anyShadeKey(row.product_id!)])));
    });
    return () => { alive = false; };
  }, [userId]);

  const steps: PageStep<Item>[] = React.useMemo(() => pageProductSteps(items ?? [], breakdowns.map((post) => post.id)), [items, breakdowns]);
  const productCount = steps.reduce((sum, step) => sum + step.shown.length + step.more.length, 0);
  // The facts line is about what the adder brought: their own breakdown's products only.
  const adderId = breakdowns.length ? breakdowns[breakdowns.length - 1].id : null;
  const adderRows = adderId ? pageProductSteps((items ?? []).filter((item) => item.postId === adderId), [adderId]).flatMap((step) => [...step.shown, ...step.more]) : [];

  const media = original ? postMediaLayout({
    photos: [],
    link: {
      url: original.link_url, platform: original.link_platform, owner: "other", status: original.link_status as any,
      coverUrl: coverUrl(SUPABASE_URL, original.link_cover_path, original.link_status), author: original.link_author, title: original.link_title,
    },
  }) : null;
  const video = media?.quote?.video ?? null;
  // Only a visible original: a page whose breakdowns are all hidden keeps no way to the link.
  const viewOriginal = media?.source?.url ?? null;
  const source = pageSourceLine({
    breakdown: original ? { author: original.link_author, platform: original.link_platform } : null,
    guessers: breakdowns.length ? [] : guesses.map((post) => post.username ?? "").filter(Boolean),
  });
  const credits = creditLines(breakdowns.find((post) => creditLines(post.credits).length)?.credits ?? null);
  const note = adder ? addedByNote({ caption: adder.body, productCount: adderRows.length, prCount: adderRows.filter((row) => row.item.isPr).length, fromVideo: !!video }) : null;
  const connect = `look:${page.id}`;

  async function toggleSave() {
    if (!userId) { window.location.href = "/login"; return; }
    const was = saved;
    setSaved(!was);
    const res = was
      ? await (supabase as any).from("saved_looks").delete().eq("user_id", userId).eq("page_id", page.id)
      : await (supabase as any).from("saved_looks").insert({ user_id: userId, page_id: page.id });
    if (res.error && !(!was && res.error.code === "23505")) { setSaved(was); toast.error("Couldn't save this look. Try again."); return; }
    toast(was ? "Removed from Saved" : "Saved to your Looks");
  }

  async function ownThis(row: Item) {
    if (!userId || !row.productId) return;
    const key = ownedKey(row.productId, row.shade);
    setOwned((set) => new Set(set).add(key));
    // I own this goes to My Shelf, Using (design: "A のページの I own this"). No rating, so it is never a review;
    // no source post, because the look is someone else's.
    const product = row.product;
    const res = product ? await supabase.from("shelf_items").insert({
      user_id: userId, product_id: row.productId, product_name: product.name, brand: product.brand, category: product.category ?? "Other",
      image_url: product.image_url, emoji: null, match: null, is_top_pick: false, is_public: true, status: null, is_pr: false,
      shade: row.shade?.trim() || null, source_post_id: null,
    } as any) : { error: new Error("not in the catalog") };
    if (res.error) {
      setOwned((set) => { const next = new Set(set); next.delete(key); return next; });
      toast.error("Couldn't add it to your Shelf. Try again.");
      return;
    }
    toast("Added to My Shelf · Using");
  }

  return (
    <div>
      {page.person && (
        <Link to="/people/$slug" params={{ slug: page.person.slug }} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, margin: "-8px 0 4px", fontSize: 14, color: CRIMSON, textDecoration: "none" }}>
          {seeAllLooksLabel(page.person.name)}
        </Link>
      )}

      {video && (
        <div style={{ aspectRatio: "4 / 5", borderRadius: 12, overflow: "hidden", border: CARD_BORDER, marginBottom: 10 }}>
          <LookLinkVideo video={video} postId={original!.id} label={page.name} onRemoved={() => {}} />
        </div>
      )}
      {/* A makeup artist's client work with photos only (A1, no link): its first photo is the page's picture. */}
      {!video && !(original && coverUrl(SUPABASE_URL, original.link_cover_path, original.link_status)) && artistPhoto && (
        <img src={artistPhoto} alt="" style={{ display: "block", width: "100%", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 12, border: CARD_BORDER, marginBottom: 10 }} />
      )}
      {!video && original && coverUrl(SUPABASE_URL, original.link_cover_path, original.link_status) && (
        <img src={coverUrl(SUPABASE_URL, original.link_cover_path, original.link_status)!} alt="" style={{ display: "block", width: "100%", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 12, border: CARD_BORDER, marginBottom: 10 }} />
      )}
      {media?.note && <p style={{ margin: "0 0 10px", fontSize: 13, color: CAPTION }}>{media.note}</p>}

      {(source || viewOriginal) && (
        <p style={{ margin: "0 0 6px", fontSize: 13, color: CAPTION, overflowWrap: "anywhere" }}>
          {source}
          {source && viewOriginal && " · "}
          {viewOriginal && (
            <a href={viewOriginal} target="_blank" rel="noopener noreferrer" style={{ color: CAPTION, textDecoration: "underline", textUnderlineOffset: 3, display: "inline-block", padding: "12px 0", margin: "-12px 0" }}>View original</a>
          )}
        </p>
      )}
      {credits.length > 0 && <p style={{ margin: "0 0 6px", fontSize: 13, color: ESPRESSO, overflowWrap: "anywhere" }}>{credits.join(" · ")}</p>}
      {adder && (
        <p style={{ margin: "0 0 12px", fontSize: 13, color: CAPTION, overflowWrap: "anywhere" }}>
          Added by{" "}
          {adder.username ? <Link to="/profile/$username" params={{ username: adder.username }} style={{ color: ESPRESSO, textDecoration: "none", fontWeight: 500 }}>@{adder.username}</Link> : "a member"}
          {note && <> · {note.quoted ? <span style={{ color: ESPRESSO }}>"{note.text}"</span> : note.text}</>}
        </p>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "4px 0 16px" }}>
        <button type="button" onClick={() => void toggleSave()} aria-pressed={!!saved} disabled={saved === null && !!userId} style={pill(false)}>
          {saved ? "Saved" : "Save look"}
        </button>
        <a href={`/tea-products?connect=${connect}&intent=tried`} style={pill(true)}>I tried this</a>
        {breakdowns.length === 0 && <a href={`/tea-products?connect=${connect}&intent=guess`} style={pill(false)}>Guess the products</a>}
      </div>

      {itemsFailed && <p style={{ margin: "0 0 14px", fontSize: 13, color: CAPTION }}>Couldn't load the products. Reload to try again.</p>}
      {countsFailed && steps.length > 0 && <p style={{ margin: "0 0 8px", fontSize: 12, color: CAPTION }}>Couldn't load review counts.</p>}
      {steps.length > 0 && (
        <section aria-label="Products" style={{ marginBottom: 18 }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase", color: CAPTION }}>
            {breakdowns.length ? `Products · ${productCount}` : "Guessed"}
          </h2>
          {steps.map((step) => {
            const expanded = open.has(step.key);
            const rows = expanded ? [...step.shown, ...step.more] : step.shown;
            return (
              <div key={step.key} style={{ marginBottom: 12 }}>
                {step.label && <div style={{ fontSize: 12, fontWeight: 600, color: ESPRESSO, margin: "0 0 4px" }}>{step.label}</div>}
                {rows.map((row) => (
                  <ProductRow key={row.key} row={row.item} guessedBy={row.guessedBy} reviews={row.item.productId ? reviews.get(row.item.productId) ?? 0 : 0}
                    owned={!!row.item.productId && (owned.has(ownedKey(row.item.productId, row.item.shade)) || owned.has(anyShadeKey(row.item.productId)))} canOwn={!!userId} onOwn={() => void ownThis(row.item)} />
                ))}
                {step.more.length > 0 && !expanded && (
                  <button type="button" onClick={() => setOpen((set) => new Set(set).add(step.key))}
                    style={{ minHeight: 44, padding: 0, border: "none", background: "transparent", color: CRIMSON, fontSize: 13, cursor: "pointer" }}>
                    + {step.more.length} more
                  </button>
                )}
              </div>
            );
          })}
          {showAddGuess(steps, breakdowns.length > 0) && (
            <a href={`/tea-products?connect=${connect}&intent=guess`} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: 13, color: CRIMSON, textDecoration: "none" }}>
              + Something missing? Add a guess
            </a>
          )}
        </section>
      )}
    </div>
  );
}

function ProductRow({ row, guessedBy, reviews, owned, canOwn, onOwn }: { row: Item; guessedBy: number; reviews: number; owned: boolean; canOwn: boolean; onOwn: () => void }) {
  const name = row.product ? [row.product.brand, row.product.name].filter(Boolean).join(" ") : (row.freeName ?? "").trim();
  const meta = [row.shade?.trim() || null, row.isPr ? "PR" : null, row.product ? reviewCountLabel(reviews) : "Not on Skintea yet", guessedBy > 0 ? `Guessed by ${guessedBy}` : null].filter(Boolean).join(" · ");
  const body = (
    <>
      {row.product?.image_url
        ? <img src={row.product.image_url} alt="" loading="lazy" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", border: CARD_BORDER, flexShrink: 0, background: "#fff" }} />
        : <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 8, border: CARD_BORDER, flexShrink: 0, background: "#F5F0EB" }} />}
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontSize: 14, color: ESPRESSO, overflowWrap: "anywhere" }}>{name}</span>
        {meta && <span style={{ display: "block", fontSize: 12, color: CAPTION }}>{meta}</span>}
      </span>
    </>
  );
  const rowStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10, minHeight: 56, padding: "6px 0", textDecoration: "none", color: ESPRESSO, flex: 1, minWidth: 0 };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, borderBottom: CARD_BORDER }}>
      {row.productId ? <Link to="/product-detail/$id" params={{ id: row.productId }} style={rowStyle}>{body}</Link> : <div style={rowStyle}>{body}</div>}
      {row.productId && canOwn && (
        owned
          ? <span style={{ fontSize: 12, color: CAPTION, flexShrink: 0 }}>On your Shelf</span>
          : <button type="button" onClick={onOwn} style={{ minHeight: 44, padding: "0 10px", border: "none", background: "transparent", color: CRIMSON, fontSize: 12, cursor: "pointer", flexShrink: 0 }}>I own this</button>
      )}
    </div>
  );
}
