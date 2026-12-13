/* The Look Tea composer's product slots, product picker and hashtag field (2026-12-13).
 * Everything shown comes from the catalog, the poster's own shelf or real hashtag usage; nothing is a stand-in.
 * Inputs use 16px text so phones do not zoom the page when one is focused. */
import * as React from "react";
import { ChevronDown, ChevronRight, Plus, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  BORDER, CAPTION, CARD_BORDER, CARD_WHITE, CRIMSON, DISABLED, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE,
} from "@/components/TalkPostCard";
import {
  LOOK_SLOTS, draftItemName, familyCountLabel, groupProductFamilies, searchWords, slotFilter, slotLabel,
  slotMatchesProduct, variantLabel, withHashtag,
  type CatalogRow, type LookDraftItem, type LookProduct, type LookSlotKey, type ProductFamily,
} from "@/lib/lookSlots";

export const LOOK_VERDICTS = ["Repurchased", "Would buy again", "On the fence", "Wouldn't repurchase"] as const;

export const LOOK_INPUT: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", minHeight: 44, background: CARD_WHITE, border: CARD_BORDER, borderRadius: 10,
  padding: "10px 12px", fontSize: 16, color: ESPRESSO, outline: "none", fontFamily: SANS,
};

const SMALL_LABEL: React.CSSProperties = { fontSize: 13, fontWeight: 500, color: CAPTION, margin: "12px 0 6px" };

export type LookPick = { product: LookProduct | null; freeName: string | null; shade: string; verdict: string | null; isPr: boolean };

export function LookVerdictChips({ value, onChange, name }: { value: string | null; onChange: (value: string | null) => void; name: string }) {
  return (
    <div role="group" aria-label={`Verdict for ${name}`} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {LOOK_VERDICTS.map((option) => {
        const on = value === option;
        const tone = option === "Wouldn't repurchase" ? CRIMSON : ESPRESSO;
        return (
          <button
            type="button"
            key={option}
            aria-pressed={on}
            onClick={() => onChange(on ? null : option)}
            style={{ fontSize: 13, minHeight: 44, padding: "0 12px", borderRadius: 999, cursor: "pointer", fontFamily: SANS, background: on ? tone : CARD_WHITE, color: on ? WARM_WHITE : tone, border: `1px solid ${on ? tone : BORDER}` }}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

export function LookPrToggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%", minHeight: 44, padding: "6px 0", background: "none", border: "none", color: ESPRESSO, fontSize: 13, cursor: "pointer", fontFamily: SANS }}
    >
      <span>PR / gifted</span>
      <span aria-hidden="true" style={{ width: 40, height: 24, borderRadius: 999, padding: 3, background: value ? ESPRESSO : BORDER, boxSizing: "border-box" }}>
        <span style={{ display: "block", width: 18, height: 18, borderRadius: "50%", background: WARM_WHITE, transform: value ? "translateX(16px)" : "translateX(0)" }} />
      </span>
    </button>
  );
}

function Thumb({ src, size = 40, round = false }: { src: string | null; size?: number; round?: boolean }) {
  return (
    <span style={{ display: "block", width: size, height: size, flexShrink: 0, overflow: "hidden", borderRadius: round ? "50%" : 8, border: CARD_BORDER, background: NEUTRAL_FILL }}>
      {src && <img src={src} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
    </span>
  );
}

const PR_MARK: React.CSSProperties = { border: CARD_BORDER, borderRadius: 4, color: ESPRESSO, padding: "1px 4px", fontSize: 11, lineHeight: 1.3, fontWeight: 600, flexShrink: 0 };

/* ---------- Slots in the form ---------- */

export function LookSlotList({
  items, selectedId, onSelect, onChange, onRemove, onAdd, canAdd, hasPhotos,
}: {
  /** In slot order; an item's number on the photo is its place in this list. */
  items: LookDraftItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (id: string, patch: Partial<LookDraftItem>) => void;
  onRemove: (id: string) => void;
  onAdd: (slot: LookSlotKey) => void;
  canAdd: boolean;
  hasPhotos: boolean;
}) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 2 }}>What did you use?</div>
      <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>Add at least one product. Each one needs a verdict.</div>
      <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
        {LOOK_SLOTS.map((slot, slotIndex) => {
          const inSlot = items.filter((item) => item.slot === slot.key);
          return (
            <section key={slot.key} id={`look-slot-${slot.key}`} aria-label={slot.label} style={{ borderTop: slotIndex === 0 ? "none" : CARD_BORDER, padding: "2px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 500, color: ESPRESSO }}>{slot.label}</span>
                <button
                  type="button"
                  disabled={!canAdd}
                  onClick={() => onAdd(slot.key)}
                  aria-label={`Add to ${slot.label}`}
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44, padding: "0 10px", background: "none", border: "none", color: canAdd ? CRIMSON : DISABLED, fontSize: 13, fontWeight: 500, cursor: canAdd ? "pointer" : "not-allowed", fontFamily: SANS }}
                >
                  <Plus size={14} aria-hidden="true" /> Add
                </button>
              </div>
              {inSlot.map((item) => {
                const number = items.indexOf(item) + 1;
                const name = draftItemName(item);
                const shade = item.shade.trim();
                const open = selectedId === item.id;
                const pinned = item.pinX !== null && item.pinY !== null;
                return (
                  <div key={item.id} style={{ borderTop: CARD_BORDER, padding: "4px 0 8px" }}>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={`${name}${shade ? `, ${shade}` : ""}: ${item.verdict ?? "no verdict yet"}`}
                      onClick={() => onSelect(open ? null : item.id)}
                      style={{ width: "100%", minHeight: 52, display: "flex", alignItems: "center", gap: 9, padding: 0, background: "none", border: "none", textAlign: "left", cursor: "pointer", fontFamily: SANS }}
                    >
                      <span style={{ width: 22, height: 22, borderRadius: "50%", background: open ? CRIMSON : ESPRESSO, color: WARM_WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, flexShrink: 0 }}>{number}</span>
                      <Thumb src={item.product?.image ?? null} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {name}{shade ? ` · ${shade}` : ""}
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, fontSize: 13, color: item.verdict ? (item.verdict === "Wouldn't repurchase" ? CRIMSON : CAPTION) : CRIMSON }}>
                          {item.verdict ?? "Pick a verdict"}
                          {item.isPr && <span style={PR_MARK}>PR</span>}
                        </span>
                      </span>
                      <ChevronDown size={18} color={CAPTION} aria-hidden="true" style={{ flexShrink: 0, transform: open ? "rotate(180deg)" : "none" }} />
                    </button>
                    {open && (
                      <div style={{ paddingTop: 6 }}>
                        <LookVerdictChips value={item.verdict} onChange={(verdict) => onChange(item.id, { verdict })} name={name} />
                        <LookPrToggle value={item.isPr} onChange={(isPr) => onChange(item.id, { isPr })} />
                        {hasPhotos && (
                          <div style={{ fontSize: 13, color: CAPTION, lineHeight: 1.5 }}>
                            {pinned ? `Number ${number} is pinned on photo ${item.pinPhoto + 1}. Tap the photo to move it.` : `Optional: tap the photo above to pin number ${number} on it.`}
                          </div>
                        )}
                        <div style={{ display: "flex", gap: 4, marginLeft: -8 }}>
                          {pinned && (
                            <button type="button" onClick={() => onChange(item.id, { pinX: null, pinY: null, pinPhoto: 0 })} style={{ minHeight: 44, padding: "0 8px", background: "none", border: "none", color: ESPRESSO, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
                              Remove pin
                            </button>
                          )}
                          <button type="button" onClick={() => onRemove(item.id)} aria-label={`Remove ${name}`} style={{ minHeight: 44, padding: "0 8px", background: "none", border: "none", color: CRIMSON, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
                            Remove product
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Picker for one slot ---------- */

const CATALOG_COLS = "id, name, brand, image_url, shade_name, size_variant, product_family_name";

type ShelfPick = { key: string; product: LookProduct; shade: string; isPr: boolean };

type ShelfProduct = {
  id: string; name: string; brand: string | null; image_url: string | null; shade_name: string | null;
  product_family_name: string | null; category: string | null; subcategory: string | null;
};
type ShelfRow = {
  id: string; shade: string | null; is_pr: boolean; rebought_at: string | null;
  products: ShelfProduct | ShelfProduct[] | null;
};

function toLookProduct(row: Pick<CatalogRow, "id" | "name" | "brand" | "image_url" | "shade_name" | "product_family_name">): LookProduct {
  return { id: row.id, name: row.name, brand: row.brand ?? "", image: row.image_url, shadeName: row.shade_name, familyName: row.product_family_name };
}

/** The poster's own shelf products that belong in this slot. Read-only. */
function useShelfPicks(userId: string, slot: LookSlotKey): ShelfPick[] {
  const [picks, setPicks] = React.useState<ShelfPick[]>([]);
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.from("shelf_items")
        .select("id, shade, is_pr, rebought_at, products(id, name, brand, image_url, shade_name, product_family_name, category, subcategory)")
        .eq("user_id", userId).not("product_id", "is", null).order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) { console.error("shelf read failed", error); setPicks([]); return; }
      const next: ShelfPick[] = [];
      for (const row of (data ?? []) as unknown as ShelfRow[]) {
        const product = Array.isArray(row.products) ? (row.products[0] ?? null) : row.products;
        if (!product || !slotMatchesProduct(slot, product.category, product.subcategory)) continue;
        next.push({
          key: row.id,
          product: toLookProduct({ ...product }),
          shade: (row.shade ?? product.shade_name ?? "").trim(),
          // A PR item the poster has since bought again is no longer a gift on their shelf.
          isPr: row.is_pr && !row.rebought_at,
        });
      }
      setPicks(next);
    })();
    return () => { cancelled = true; };
  }, [userId, slot]);
  return picks;
}

type CatalogState = { status: "idle" | "loading" | "done" | "failed"; families: ProductFamily[]; total: number };

function useSlotCatalog(slot: LookSlotKey, allCategories: boolean, term: string): CatalogState {
  const [state, setState] = React.useState<CatalogState>({ status: "idle", families: [], total: 0 });
  React.useEffect(() => {
    const words = searchWords(term);
    const filter = allCategories ? null : slotFilter(slot);
    // Every category at once is only searched, never listed; a slot with no catalog category has nothing to list.
    if ((allCategories && words.join("").length < 2) || (!allCategories && !filter)) {
      setState({ status: "idle", families: [], total: 0 });
      return;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, status: "loading" }));
    const timer = window.setTimeout(async () => {
      let query = supabase.from("products").select(CATALOG_COLS).eq("is_active", true);
      if (filter) query = query.or(filter);
      for (const word of words) query = query.or(`name.ilike.%${word}%,brand.ilike.%${word}%,product_family_name.ilike.%${word}%`);
      const { data, error } = await query.order("brand").order("name").limit(1000);
      if (cancelled) return;
      if (error) { console.error("catalog search failed", error); setState({ status: "failed", families: [], total: 0 }); return; }
      const grouped = groupProductFamilies((data ?? []) as CatalogRow[], 50);
      setState({ status: "done", families: grouped.families, total: grouped.total });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [slot, allCategories, term]);
  return state;
}

export function LookProductPicker({
  slot, userId, taken, onAdd,
}: {
  slot: LookSlotKey;
  userId: string;
  /** Products already in the look, so the shelf list does not offer them twice. */
  taken: { productId: string | null; shade: string }[];
  onAdd: (pick: LookPick) => void;
}) {
  const label = slotLabel(slot) ?? "this slot";
  const [allCategories, setAllCategories] = React.useState(false);
  const [term, setTerm] = React.useState("");
  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const [variantId, setVariantId] = React.useState<string | null>(null);
  const [verdict, setVerdict] = React.useState<string | null>(null);
  const [isPr, setIsPr] = React.useState(false);
  const [freeOpen, setFreeOpen] = React.useState(false);
  const [freeName, setFreeName] = React.useState("");
  const [freeShade, setFreeShade] = React.useState("");
  const [freeVerdict, setFreeVerdict] = React.useState<string | null>(null);
  const [freePr, setFreePr] = React.useState(false);

  const shelf = useShelfPicks(userId, slot).filter((pick) =>
    !taken.some((item) => item.productId === pick.product.id && item.shade.trim().toLowerCase() === pick.shade.toLowerCase()));
  const catalog = useSlotCatalog(slot, allCategories, term);
  const hasMapping = slotFilter(slot) !== null;

  const openFamily = (family: ProductFamily) => {
    const closing = openKey === family.key;
    setOpenKey(closing ? null : family.key);
    setVariantId(!closing && family.variants.length === 1 ? (family.variants[0]?.id ?? null) : null);
    setVerdict(null);
    setIsPr(false);
  };

  const freeReady = !!freeName.trim() && !!freeVerdict;

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 16, fontFamily: SANS }}>
      {shelf.length > 0 && (
        <section aria-label="From your shelf" style={{ marginBottom: 16 }}>
          <div style={{ ...SMALL_LABEL, marginTop: 0 }}>From your shelf</div>
          <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
            {shelf.map((pick, index) => {
              const name = pick.product.familyName?.trim() || pick.product.name;
              return (
                <button
                  type="button"
                  key={pick.key}
                  onClick={() => onAdd({ product: pick.product, freeName: null, shade: pick.shade, verdict: null, isPr: pick.isPr })}
                  aria-label={`Add ${name}${pick.shade ? `, ${pick.shade}` : ""} from your shelf`}
                  style={{ width: "100%", minHeight: 56, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "none", border: "none", borderTop: index === 0 ? "none" : CARD_BORDER, textAlign: "left", cursor: "pointer", fontFamily: SANS }}
                >
                  <Thumb src={pick.product.image} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO }}>{name}{pick.shade ? ` · ${pick.shade}` : ""}</span>
                    <span style={{ display: "block", fontSize: 13, color: CAPTION }}>{pick.product.brand}</span>
                  </span>
                  <Plus size={16} color={CAPTION} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div style={{ position: "relative" }}>
        <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: CAPTION }} />
        <input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={allCategories ? "Search every category" : `Search ${label}`}
          aria-label={allCategories ? "Search every category" : `Search ${label}`}
          style={{ ...LOOK_INPUT, borderRadius: 999, paddingLeft: 38 }}
        />
      </div>
      <button
        type="button"
        onClick={() => { setAllCategories((value) => !value); setOpenKey(null); }}
        style={{ minHeight: 44, padding: "0 4px", background: "none", border: "none", color: ESPRESSO, fontSize: 13, textDecoration: "underline", cursor: "pointer", fontFamily: SANS }}
      >
        {allCategories ? `Back to ${label} only` : "Search all categories"}
      </button>

      {!allCategories && !hasMapping && (
        <p style={{ margin: "4px 0 10px", fontSize: 13, color: CAPTION, lineHeight: 1.5 }}>
          The catalog has no {label} products yet. Search all categories, or add yours by name below.
        </p>
      )}
      {allCategories && catalog.status === "idle" && (
        <p style={{ margin: "4px 0 10px", fontSize: 13, color: CAPTION }}>Type at least 2 letters to search every category.</p>
      )}
      {catalog.status === "loading" && catalog.families.length === 0 && (
        <p role="status" style={{ margin: "4px 0 10px", fontSize: 13, color: CAPTION }}>Loading products…</p>
      )}
      {catalog.status === "failed" && (
        <p role="alert" style={{ margin: "4px 0 10px", fontSize: 13, color: CRIMSON }}>Couldn't load products. Try again.</p>
      )}
      {catalog.status === "done" && catalog.families.length === 0 && (
        <p style={{ margin: "4px 0 10px", fontSize: 13, color: CAPTION }}>No products match that search.</p>
      )}

      {catalog.families.length > 0 && (
        <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
          {catalog.families.map((family, index) => {
            const open = openKey === family.key;
            const count = familyCountLabel(family);
            const chosen = family.variants.find((variant) => variant.id === variantId) ?? null;
            const missing = !chosen ? (family.allShades ? "Pick a shade" : "Pick an option") : !verdict ? "Pick a verdict" : null;
            return (
              <div key={family.key} style={{ borderTop: index === 0 ? "none" : CARD_BORDER }}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => openFamily(family)}
                  style={{ width: "100%", minHeight: 60, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "none", border: "none", textAlign: "left", cursor: "pointer", fontFamily: SANS }}
                >
                  <Thumb src={family.image} size={44} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO }}>
                      {family.name}{count ? ` · ${count}` : ""}
                    </span>
                    {family.brand && <span style={{ display: "block", fontSize: 13, color: CAPTION }}>{family.brand}</span>}
                  </span>
                  {open ? <ChevronDown size={18} color={CAPTION} aria-hidden="true" /> : <ChevronRight size={18} color={CAPTION} aria-hidden="true" />}
                </button>
                {open && (
                  <div style={{ padding: "0 12px 12px" }}>
                    {family.variants.length > 1 && (
                      <div role="group" aria-label={`${family.name} ${family.allShades ? "shades" : "options"}`} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {family.variants.map((variant) => {
                          const on = variant.id === variantId;
                          const text = variantLabel(variant);
                          return (
                            <button
                              type="button"
                              key={variant.id}
                              aria-pressed={on}
                              aria-label={text}
                              onClick={() => setVariantId(on ? null : variant.id)}
                              style={{ width: 76, minHeight: 44, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "4px 0", background: "none", border: "none", cursor: "pointer", fontFamily: SANS }}
                            >
                              <span style={{ padding: 2, borderRadius: "50%", border: `2px solid ${on ? ESPRESSO : "transparent"}` }}>
                                <Thumb src={variant.image_url} size={48} round />
                              </span>
                              <span className="line-clamp-2" style={{ fontSize: 13, lineHeight: 1.25, textAlign: "center", color: on ? ESPRESSO : CAPTION, fontWeight: on ? 500 : 400, overflowWrap: "anywhere" }}>{text}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div style={SMALL_LABEL}>Your verdict</div>
                    <LookVerdictChips value={verdict} onChange={setVerdict} name={family.name} />
                    <LookPrToggle value={isPr} onChange={setIsPr} />
                    {missing && <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>{missing}</div>}
                    <button
                      type="button"
                      disabled={!!missing}
                      onClick={() => {
                        if (!chosen || !verdict) return;
                        onAdd({ product: toLookProduct(chosen), freeName: null, shade: (chosen.shade_name ?? "").trim(), verdict, isPr });
                      }}
                      style={{ width: "100%", minHeight: 44, border: "none", borderRadius: 999, background: missing ? NEUTRAL_FILL : ESPRESSO, color: missing ? DISABLED : WARM_WHITE, fontSize: 14, fontWeight: 500, cursor: missing ? "not-allowed" : "pointer", fontFamily: SANS }}
                    >
                      Add to {label}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {catalog.total > catalog.families.length && (
        <p style={{ margin: "8px 0 0", fontSize: 13, color: CAPTION }}>
          Showing {catalog.families.length} of {catalog.total} products. Type to narrow the list.
        </p>
      )}

      <div style={{ marginTop: 14 }}>
        <button
          type="button"
          aria-expanded={freeOpen}
          onClick={() => setFreeOpen((value) => !value)}
          style={{ minHeight: 44, padding: "0 4px", background: "none", border: "none", color: ESPRESSO, fontSize: 13, textDecoration: "underline", cursor: "pointer", fontFamily: SANS }}
        >
          Not in the catalog?
        </button>
        {freeOpen && (
          <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, padding: 12 }}>
            <input value={freeName} maxLength={120} onChange={(event) => setFreeName(event.target.value)} placeholder="Product name" aria-label="Product name" style={{ ...LOOK_INPUT, marginBottom: 8 }} />
            <input value={freeShade} maxLength={80} onChange={(event) => setFreeShade(event.target.value)} placeholder="Shade (optional)" aria-label="Shade (optional)" style={LOOK_INPUT} />
            <div style={SMALL_LABEL}>Your verdict</div>
            <LookVerdictChips value={freeVerdict} onChange={setFreeVerdict} name={freeName.trim() || "this product"} />
            <LookPrToggle value={freePr} onChange={setFreePr} />
            {!freeReady && <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>{!freeName.trim() ? "Type the product name" : "Pick a verdict"}</div>}
            <button
              type="button"
              disabled={!freeReady}
              onClick={() => onAdd({ product: null, freeName: freeName.trim(), shade: freeShade.trim(), verdict: freeVerdict, isPr: freePr })}
              style={{ width: "100%", minHeight: 44, border: "none", borderRadius: 999, background: freeReady ? ESPRESSO : NEUTRAL_FILL, color: freeReady ? WARM_WHITE : DISABLED, fontSize: 14, fontWeight: 500, cursor: freeReady ? "pointer" : "not-allowed", fontFamily: SANS }}
            >
              Add by name to {label}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Hashtags ---------- */

type TagCount = { hashtag: string; post_count: number };

export function LookHashtagField({ hashtags, setHashtags }: { hashtags: string[]; setHashtags: React.Dispatch<React.SetStateAction<string[]>> }) {
  const [input, setInput] = React.useState("");
  const [suggestions, setSuggestions] = React.useState<TagCount[]>([]);
  const [popular, setPopular] = React.useState<TagCount[]>([]);
  const inputId = React.useId();

  // Popular now: the 8 most used hashtags of the last 90 days. No posts with hashtags means no list at all.
  React.useEffect(() => {
    let cancelled = false;
    void supabase.rpc("product_post_hashtags", { p_days: 90, p_limit: 8 }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) { console.error("popular hashtags read failed", error); return; }
      setPopular(data ?? []);
    });
    return () => { cancelled = true; };
  }, []);

  const prefix = input.trim().replace(/^#+/, "");
  React.useEffect(() => {
    if (!prefix) { setSuggestions([]); return; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void supabase.rpc("product_post_hashtags", { p_prefix: prefix, p_limit: 8 }).then(({ data, error }) => {
        if (cancelled) return;
        if (error) { console.error("hashtag suggestions read failed", error); setSuggestions([]); return; }
        setSuggestions(data ?? []);
      });
    }, 200);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [prefix]);

  const picked = new Set(hashtags.map((tag) => tag.replace(/^#+/, "").toLowerCase()));
  const add = (value: string) => { setHashtags((prev) => withHashtag(prev, value)); setInput(""); };
  const shownSuggestions = suggestions.filter((row) => !picked.has(row.hashtag));
  const shownPopular = popular.filter((row) => !picked.has(row.hashtag));

  return (
    <div style={{ marginBottom: 14, fontFamily: SANS }}>
      <label htmlFor={inputId} style={{ display: "block", fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 6 }}>Hashtags</label>
      {hashtags.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {hashtags.map((tag) => (
            <button
              type="button"
              key={tag}
              onClick={() => setHashtags((prev) => prev.filter((value) => value !== tag))}
              aria-label={`Remove ${tag}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 12px 0 14px", border: "none", borderRadius: 999, background: ESPRESSO, color: WARM_WHITE, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}
            >
              {tag} <X size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 6 }}>
        <input
          id={inputId}
          value={input}
          maxLength={41}
          autoCapitalize="none"
          autoCorrect="off"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " " || event.key === ",") { event.preventDefault(); add(input); } }}
          placeholder="Add a hashtag"
          style={{ ...LOOK_INPUT, flex: 1, borderRadius: 999 }}
        />
        <button
          type="button"
          onClick={() => add(input)}
          disabled={!prefix}
          style={{ background: NEUTRAL_FILL, border: "none", borderRadius: 999, minHeight: 44, padding: "0 16px", fontSize: 13, color: prefix ? ESPRESSO : DISABLED, cursor: prefix ? "pointer" : "not-allowed", fontFamily: SANS }}
        >
          Add
        </button>
      </div>
      {shownSuggestions.length > 0 && (
        <div role="group" aria-label="Hashtag suggestions" style={{ marginTop: 6, background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
          {shownSuggestions.map((row, index) => (
            <button
              type="button"
              key={row.hashtag}
              onClick={() => add(row.hashtag)}
              style={{ width: "100%", minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "0 12px", background: "none", border: "none", borderTop: index === 0 ? "none" : CARD_BORDER, cursor: "pointer", fontFamily: SANS, fontSize: 13 }}
            >
              <span style={{ color: ESPRESSO, fontWeight: 500 }}>#{row.hashtag}</span>
              <span style={{ color: CAPTION }}>{row.post_count} {row.post_count === 1 ? "post" : "posts"}</span>
            </button>
          ))}
        </div>
      )}
      {shownPopular.length > 0 && (
        <div role="group" aria-label="Popular now" style={{ marginTop: 10 }}>
          <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>Popular now</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {shownPopular.map((row) => (
              <button
                type="button"
                key={row.hashtag}
                onClick={() => add(row.hashtag)}
                style={{ minHeight: 44, padding: "0 14px", border: `1px solid ${BORDER}`, borderRadius: 999, background: CARD_WHITE, color: ESPRESSO, fontSize: 13, cursor: "pointer", fontFamily: SANS }}
              >
                #{row.hashtag}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
