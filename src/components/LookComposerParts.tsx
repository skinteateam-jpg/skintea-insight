/* The Look Tea composer's picked products, two-step "Add products" flow and hashtag field (2026-12-13).
 * Everything shown comes from the catalog, the poster's own shelf or real hashtag usage; nothing is a stand-in.
 * Inputs use 16px text so phones do not zoom the page when one is focused. */
import * as React from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  BORDER, CAPTION, CARD_BORDER, CARD_WHITE, CRIMSON, DISABLED, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE,
} from "@/components/TalkPostCard";
import {
  LOOK_MAX_PRODUCTS, LOOK_SLOTS, brandsByProductCount, draftItemName, emptyLookSteps, familyCountLabel, groupItemsBySlot, groupPicksByStep, groupProductFamilies, isLookSlot,
  lookPickKey, lookRatingMissing, searchWords, slotFilter, slotForProduct, slotLabel, variantLabel, withHashtag,
  type CatalogRow, type LookDraftItem, type LookProduct, type LookSlotKey, type ProductFamily,
} from "@/lib/lookSlots";

export const LOOK_VERDICTS = ["Repurchased", "Would buy again", "On the fence", "Wouldn't repurchase"] as const;
/** One-tap labels for the rating step; the stored verdict stays the full wording. */
const SHORT_VERDICT: Record<(typeof LOOK_VERDICTS)[number], string> = {
  "Repurchased": "Repurchased", "Would buy again": "Buy again", "On the fence": "On the fence", "Wouldn't repurchase": "Wouldn't",
};
export { LOOK_MAX_PRODUCTS };
/** Shown wherever a tap cannot add because the look is full. */
const LIMIT_TEXT = `${LOOK_MAX_PRODUCTS} is the most. Remove one to add another.`;

export const LOOK_INPUT: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", minHeight: 44, background: CARD_WHITE, border: CARD_BORDER, borderRadius: 10,
  padding: "10px 12px", fontSize: 16, color: ESPRESSO, outline: "none", fontFamily: SANS,
};

const LIMIT_NOTE: React.CSSProperties = { margin: "0 0 8px", padding: "8px 10px", borderRadius: 8, background: NEUTRAL_FILL, color: CRIMSON, fontSize: 13, fontWeight: 500, lineHeight: 1.4 };
const SMALL_LABEL: React.CSSProperties = { fontSize: 13, fontWeight: 500, color: CAPTION, margin: "12px 0 6px" };

export function LookVerdictChips({
  value, onChange, name, short = false, children,
}: { value: string | null; onChange: (value: string | null) => void; name: string; short?: boolean; children?: React.ReactNode }) {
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
            aria-label={option}
            onClick={() => onChange(on ? null : option)}
            style={{ fontSize: 13, minHeight: 44, padding: "0 12px", borderRadius: 999, cursor: "pointer", fontFamily: SANS, background: on ? tone : CARD_WHITE, color: on ? WARM_WHITE : tone, border: `1px solid ${on ? tone : BORDER}` }}
          >
            {short ? SHORT_VERDICT[option] : option}
          </button>
        );
      })}
      {children}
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

const CATALOG_COLS = "id, name, brand, image_url, shade_name, size_variant, product_family_name, category, subcategory";

function toLookProduct(row: CatalogRow): LookProduct {
  return {
    id: row.id, name: row.name, brand: row.brand ?? "", image: row.image_url, shadeName: row.shade_name,
    familyName: row.product_family_name, category: row.category ?? null, subcategory: row.subcategory ?? null,
  };
}

/** A product that can be checked into the look: from the shelf, the last look, the catalog or typed by name. */
export type LookCandidate = {
  key: string;
  product: LookProduct | null;
  freeName: string | null;
  shade: string;
  isPr: boolean;
  slot: LookSlotKey;
  /** A shelf product in "Tried, not for me"; it stays in the My Shelf tab and out of the makeup-order list. */
  tried?: boolean;
};

function candidate(product: LookProduct | null, freeName: string | null, shade: string, isPr: boolean, slot?: string | null): LookCandidate {
  const cleanShade = shade.trim();
  return {
    key: lookPickKey({ product, freeName, shade: cleanShade }),
    product, freeName, shade: cleanShade, isPr,
    slot: isLookSlot(slot) ? slot : product ? slotForProduct(product.category, product.subcategory) : "other",
  };
}

const candidateName = (pick: Pick<LookCandidate, "product" | "freeName">) => draftItemName(pick);

function matchesTerm(pick: LookCandidate, term: string): boolean {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = `${candidateName(pick)} ${pick.product?.name ?? ""} ${pick.product?.brand ?? ""} ${pick.shade}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

/** A shade's place in the list of chips: full name, wraps, never cut short. */
function chipStyle(on: boolean, disabled = false): React.CSSProperties {
  return {
    minHeight: 44, maxWidth: "100%", padding: "8px 12px", borderRadius: 12, textAlign: "left", fontSize: 13, lineHeight: 1.3,
    whiteSpace: "normal", overflowWrap: "anywhere", fontFamily: SANS, cursor: disabled ? "not-allowed" : "pointer",
    background: on ? ESPRESSO : CARD_WHITE, color: on ? WARM_WHITE : disabled ? DISABLED : ESPRESSO, border: `1px solid ${on ? ESPRESSO : BORDER}`,
  };
}

/* ---------- Picked products in the form ---------- */

type FamilyShades = { status: "loading" | "done" | "failed"; variants: CatalogRow[] };

/** The other shades of a picked catalog product, size duplicates collapsed. Read-only. */
function useFamilyShades(product: LookProduct | null): FamilyShades {
  const brand = product?.brand ?? "";
  const family = product?.familyName?.trim() ?? "";
  const [state, setState] = React.useState<FamilyShades>({ status: "loading", variants: [] });
  React.useEffect(() => {
    if (!family) { setState({ status: "done", variants: [] }); return; }
    let cancelled = false;
    setState({ status: "loading", variants: [] });
    void (async () => {
      let query = supabase.from("products").select(CATALOG_COLS).eq("is_active", true).eq("product_family_name", family);
      query = brand ? query.eq("brand", brand) : query.is("brand", null);
      const { data, error } = await query.limit(1000);
      if (cancelled) return;
      if (error) { console.error("shade list read failed", error); setState({ status: "failed", variants: [] }); return; }
      const grouped = groupProductFamilies((data ?? []) as CatalogRow[], 1);
      setState({ status: "done", variants: (grouped.families[0]?.variants ?? []).filter((row) => !!row.shade_name?.trim()) });
    })();
    return () => { cancelled = true; };
  }, [brand, family]);
  return state;
}

function ShadeChips({
  label, variants, isOn, isDisabled, isBlocked, note, onPick,
}: {
  /** Chips that look unavailable but still take the tap, so the reason can be shown. */
  isBlocked?: (row: CatalogRow) => boolean;
  /** Why chips are unavailable, shown right above them. */
  note?: string | null;
  label: string;
  variants: CatalogRow[];
  isOn: (row: CatalogRow) => boolean;
  isDisabled?: (row: CatalogRow) => boolean;
  onPick: (row: CatalogRow) => void;
}) {
  const [filter, setFilter] = React.useState("");
  const needle = filter.trim().toLowerCase();
  const shown = needle ? variants.filter((row) => variantLabel(row).toLowerCase().includes(needle)) : variants;
  return (
    <div>
      {variants.length > 8 && (
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Type your shade…"
          aria-label={`Filter ${label}`}
          style={{ ...LOOK_INPUT, marginBottom: 8 }}
        />
      )}
      {note && <p role="alert" style={LIMIT_NOTE}>{note}</p>}
      <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {shown.map((row) => {
          const on = isOn(row);
          const disabled = !on && !!isDisabled?.(row);
          const blocked = !on && !disabled && !!isBlocked?.(row);
          return (
            <button type="button" key={row.id} aria-pressed={on} aria-disabled={blocked || undefined} disabled={disabled} onClick={() => onPick(row)} style={chipStyle(on, disabled || blocked)}>
              {variantLabel(row)}
            </button>
          );
        })}
      </div>
      {needle && shown.length === 0 && <div style={{ fontSize: 13, color: CAPTION, marginTop: 6 }}>No shade matches that.</div>}
    </div>
  );
}

function SlotSelect({ value, onChange, name }: { value: LookSlotKey; onChange: (slot: LookSlotKey) => void; name: string }) {
  return (
    <select
      value={value}
      aria-label={`Slot for ${name}`}
      onChange={(event) => { if (isLookSlot(event.target.value)) onChange(event.target.value); }}
      style={{ ...LOOK_INPUT, width: "auto", padding: "8px 10px" }}
    >
      {LOOK_SLOTS.map((slot) => <option key={slot.key} value={slot.key}>{slot.label}</option>)}
    </select>
  );
}

function PickedItemEditor({
  item, number, takenKeys, hasPhotos, onChange,
}: {
  item: LookDraftItem;
  number: number;
  takenKeys: Set<string>;
  hasPhotos: boolean;
  onChange: (id: string, patch: Partial<LookDraftItem>) => void;
}) {
  const name = draftItemName(item);
  const shades = useFamilyShades(item.product);
  const pinned = item.pinX !== null && item.pinY !== null;
  const ownKey = lookPickKey(item);
  return (
    <div style={{ padding: "6px 0 4px" }}>
      <LookVerdictChips value={item.verdict} onChange={(verdict) => onChange(item.id, { verdict })} name={name} />
      <LookPrToggle value={item.isPr} onChange={(isPr) => onChange(item.id, { isPr })} />
      {item.product ? (
        shades.variants.length > 1 && (
          <>
            <div style={{ ...SMALL_LABEL, marginTop: 4 }}>Shade</div>
            <ShadeChips
              label={`Shade of ${name}`}
              variants={shades.variants}
              isOn={(row) => lookPickKey({ product: toLookProduct(row), freeName: null, shade: row.shade_name ?? "" }) === ownKey}
              isDisabled={(row) => takenKeys.has(lookPickKey({ product: toLookProduct(row), freeName: null, shade: row.shade_name ?? "" }))}
              onPick={(row) => onChange(item.id, { product: toLookProduct(row), shade: (row.shade_name ?? "").trim() })}
            />
          </>
        )
      ) : (
        <>
          <div style={{ ...SMALL_LABEL, marginTop: 4 }}>Shade</div>
          <input
            value={item.shade}
            maxLength={80}
            onChange={(event) => onChange(item.id, { shade: event.target.value })}
            placeholder="Shade (optional)"
            aria-label={`Shade of ${name}`}
            style={LOOK_INPUT}
          />
        </>
      )}
      {shades.status === "failed" && <div role="alert" style={{ fontSize: 13, color: CRIMSON, marginTop: 6 }}>Couldn't load the shades. Try again.</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
        <span style={{ fontSize: 13, color: CAPTION }}>Shown under</span>
        <SlotSelect value={item.slot} onChange={(slot) => onChange(item.id, { slot })} name={name} />
      </div>
      {hasPhotos && (
        <div style={{ fontSize: 13, color: CAPTION, lineHeight: 1.5, marginTop: 8 }}>
          {pinned ? `Number ${number} is pinned on photo ${item.pinPhoto + 1}. Tap the photo to move it.` : `Optional: tap the photo above to pin number ${number} on it.`}
        </div>
      )}
      {pinned && (
        <button type="button" onClick={() => onChange(item.id, { pinX: null, pinY: null, pinPhoto: 0 })} style={{ minHeight: 44, padding: "0 8px", marginLeft: -8, background: "none", border: "none", color: ESPRESSO, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
          Remove pin
        </button>
      )}
    </div>
  );
}

export function LookPickedList({
  items, selectedId, onSelect, onChange, onRemove, onAdd, canAdd, hasPhotos,
}: {
  /** In slot order; an item's number on the photo is its place in this list. */
  items: LookDraftItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (id: string, patch: Partial<LookDraftItem>) => void;
  onRemove: (id: string) => void;
  /** Opens the Add products step, at a makeup step when one is given. */
  onAdd: (slot?: LookSlotKey) => void;
  canAdd: boolean;
  hasPhotos: boolean;
}) {
  const groups = groupItemsBySlot(items);
  const empty = items.length === 0;
  // A reminder only, never a requirement: the makeup steps that still have nothing in them.
  const forgot = !empty && canAdd ? emptyLookSteps(items) : [];
  const firstForgot = forgot[0];
  return (
    <section id="look-products" aria-label="What did you use?" style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 2 }}>What did you use?</div>
      <div style={{ fontSize: 13, color: CAPTION, marginBottom: 8 }}>Add at least one product. Each one needs a verdict.</div>
      {groups.length > 0 && (
        <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden", marginBottom: 8 }}>
          {groups.map((group, groupIndex) => (
            <section key={group.key} aria-label={group.label ?? "Products"} style={{ borderTop: groupIndex === 0 ? "none" : CARD_BORDER, padding: "8px 12px 2px" }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: CAPTION }}>{group.label}</div>
              {group.items.map((item) => {
                const number = items.indexOf(item) + 1;
                const name = draftItemName(item);
                const shade = item.shade.trim();
                const open = selectedId === item.id;
                const bad = item.verdict === "Wouldn't repurchase";
                return (
                  <div key={item.id} style={{ padding: "2px 0 6px" }}>
                    <div style={{ display: "flex", alignItems: "center" }}>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={`${name}${shade ? `, ${shade}` : ""}: ${item.verdict ?? "no verdict yet"}. Change verdict or shade`}
                        onClick={() => onSelect(open ? null : item.id)}
                        style={{ flex: 1, minWidth: 0, minHeight: 56, display: "flex", alignItems: "center", gap: 9, padding: 0, background: "none", border: "none", textAlign: "left", cursor: "pointer", fontFamily: SANS }}
                      >
                        <span style={{ width: 22, height: 22, borderRadius: "50%", background: open ? CRIMSON : ESPRESSO, color: WARM_WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, flexShrink: 0 }}>{number}</span>
                        <Thumb src={item.product?.image ?? null} />
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span className="line-clamp-2" style={{ fontSize: 14, fontWeight: 500, color: ESPRESSO, lineHeight: 1.3, overflowWrap: "anywhere" }}>{name}</span>
                          {shade && <span style={{ display: "block", fontSize: 13, color: CAPTION, lineHeight: 1.3, overflowWrap: "anywhere" }}>{shade}</span>}
                          <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                            <span style={{ fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 999, background: item.verdict ? (bad ? CRIMSON : ESPRESSO) : CARD_WHITE, color: item.verdict ? WARM_WHITE : CRIMSON, border: `1px solid ${item.verdict ? (bad ? CRIMSON : ESPRESSO) : CRIMSON}` }}>
                              {item.verdict ?? "Pick a verdict"}
                            </span>
                            {item.isPr && <span style={PR_MARK}>PR</span>}
                          </span>
                        </span>
                        <ChevronDown size={18} color={CAPTION} aria-hidden="true" style={{ flexShrink: 0, transform: open ? "rotate(180deg)" : "none" }} />
                      </button>
                      <button type="button" onClick={() => onRemove(item.id)} aria-label={`Remove ${name}`} style={{ width: 44, height: 44, marginRight: -10, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer" }}>
                        <X size={16} color={CAPTION} aria-hidden="true" />
                      </button>
                    </div>
                    {open && (
                      <PickedItemEditor
                        item={item}
                        number={number}
                        hasPhotos={hasPhotos}
                        onChange={onChange}
                        takenKeys={new Set(items.filter((other) => other.id !== item.id).map(lookPickKey))}
                      />
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
      {firstForgot && (
        <div style={{ marginBottom: 10 }}>
          <div role="group" aria-label="Forgot anything?" style={{ display: "flex", alignItems: "center", gap: 8, border: `1px dashed ${BORDER}`, borderRadius: 12, padding: "4px 4px 4px 12px", color: CAPTION, fontSize: 13, lineHeight: 1.4 }}>
            <span style={{ flex: 1, minWidth: 0, padding: "6px 0" }}>Forgot anything? {forgot.map((step) => step.label).join(" · ")}</span>
            <button
              type="button"
              onClick={() => onAdd(firstForgot.key)}
              aria-label={`Add ${forgot.map((step) => step.label).join(", ")}`}
              style={{ minHeight: 44, padding: "0 12px", flexShrink: 0, display: "flex", alignItems: "center", gap: 4, background: "none", border: "none", color: ESPRESSO, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}
            >
              <Plus size={14} aria-hidden="true" /> Add
            </button>
          </div>
          <div style={{ fontSize: 12, color: CAPTION, marginTop: 4 }}>Optional. You can post without them.</div>
        </div>
      )}
      <button
        type="button"
        disabled={!canAdd}
        onClick={() => onAdd()}
        style={{
          width: "100%", minHeight: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 999, fontSize: 14, fontWeight: 500,
          fontFamily: SANS, cursor: canAdd ? "pointer" : "not-allowed",
          background: empty ? ESPRESSO : CARD_WHITE, color: !canAdd ? DISABLED : empty ? WARM_WHITE : ESPRESSO, border: `1px solid ${!canAdd ? BORDER : ESPRESSO}`,
        }}
      >
        {!empty && <Plus size={16} aria-hidden="true" />} Add products
      </button>
      {!canAdd && <div style={{ fontSize: 13, color: CAPTION, marginTop: 6 }}>{LIMIT_TEXT}</div>}
    </section>
  );
}

/* ---------- Step 1: add products (multi-select) ---------- */

type JoinedProduct = CatalogRow | CatalogRow[] | null;
type ShelfRow = { id: string; status: string | null; product_name: string | null; brand: string | null; image_url: string | null; shade: string | null; is_pr: boolean; rebought_at: string | null; products: JoinedProduct };
type LastItemRow = { position: number; slot: string | null; free_name: string | null; shade: string | null; is_pr: boolean; products: JoinedProduct };
type PickList = { status: "loading" | "done" | "failed"; picks: LookCandidate[] };

const joined = (value: JoinedProduct): CatalogRow | null => Array.isArray(value) ? (value[0] ?? null) : value;

function uniquePicks(list: LookCandidate[]): LookCandidate[] {
  const seen = new Set<string>();
  return list.filter((pick) => (seen.has(pick.key) ? false : (seen.add(pick.key), true)));
}

/** Everything on the poster's own shelf, newest first. Read-only. */
function useShelfPicks(userId: string): PickList {
  const [state, setState] = React.useState<PickList>({ status: "loading", picks: [] });
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.from("shelf_items")
        .select(`id, status, product_name, brand, image_url, shade, is_pr, rebought_at, products(${CATALOG_COLS})`)
        .eq("user_id", userId).order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) { console.error("shelf read failed", error); setState({ status: "failed", picks: [] }); return; }
      const next: LookCandidate[] = [];
      for (const row of (data ?? []) as unknown as ShelfRow[]) {
        const product = joined(row.products);
        // A PR item the poster has since bought again is no longer a gift on their shelf.
        const isPr = row.is_pr && !row.rebought_at;
        const tried = row.status === "tossed";
        if (product) next.push({ ...candidate(toLookProduct(product), null, row.shade ?? product.shade_name ?? "", isPr), tried });
        else if (row.product_name?.trim()) next.push({ ...candidate(null, row.product_name.trim(), row.shade ?? "", isPr), tried });
      }
      setState({ status: "done", picks: uniquePicks(next) });
    })();
    return () => { cancelled = true; };
  }, [userId]);
  return state;
}

/** The products of the poster's most recent Look Tea, in its order. Read-only. */
function useLastLookPicks(userId: string): PickList {
  const [state, setState] = React.useState<PickList>({ status: "loading", picks: [] });
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: posts, error: postError } = await supabase.from("product_posts")
        .select("id").eq("user_id", userId).eq("post_type", "look-tea").order("created_at", { ascending: false }).limit(1);
      if (cancelled) return;
      if (postError) { console.error("last look read failed", postError); setState({ status: "failed", picks: [] }); return; }
      const postId = (posts as { id: string }[] | null)?.[0]?.id;
      if (!postId) { setState({ status: "done", picks: [] }); return; }
      const { data, error } = await supabase.from("product_post_items")
        .select(`position, slot, free_name, shade, is_pr, products(${CATALOG_COLS})`).eq("post_id", postId).order("position");
      if (cancelled) return;
      if (error) { console.error("last look items read failed", error); setState({ status: "failed", picks: [] }); return; }
      const next: LookCandidate[] = [];
      for (const row of (data ?? []) as unknown as LastItemRow[]) {
        const product = joined(row.products);
        if (product) next.push(candidate(toLookProduct(product), null, row.shade ?? product.shade_name ?? "", row.is_pr, row.slot));
        else if (row.free_name?.trim()) next.push(candidate(null, row.free_name.trim(), row.shade ?? "", row.is_pr, row.slot));
      }
      setState({ status: "done", picks: uniquePicks(next) });
    })();
    return () => { cancelled = true; };
  }, [userId]);
  return state;
}

type CatalogState = { status: "idle" | "loading" | "done" | "failed"; families: ProductFamily[]; total: number };

/** Catalog search, one row per product family: over every category, or only a makeup step's categories when one is given. */
function useCatalogSearch(term: string, scope: LookSlotKey | null): CatalogState {
  const [state, setState] = React.useState<CatalogState>({ status: "idle", families: [], total: 0 });
  React.useEffect(() => {
    const words = searchWords(term);
    if (words.join("").length < 2) { setState({ status: "idle", families: [], total: 0 }); return; }
    const scopeFilter = scope ? slotFilter(scope) : null;
    // A step the catalog has no category for (Brows today) has nothing to search.
    if (scope && !scopeFilter) { setState({ status: "done", families: [], total: 0 }); return; }
    let cancelled = false;
    setState((prev) => ({ ...prev, status: "loading" }));
    const timer = window.setTimeout(async () => {
      let query = supabase.from("products").select(CATALOG_COLS).eq("is_active", true);
      if (scopeFilter) query = query.or(scopeFilter);
      for (const word of words) query = query.or(`name.ilike.%${word}%,brand.ilike.%${word}%,product_family_name.ilike.%${word}%`);
      const { data, error } = await query.order("brand").order("name").limit(1000);
      if (cancelled) return;
      if (error) { console.error("catalog search failed", error); setState({ status: "failed", families: [], total: 0 }); return; }
      const grouped = groupProductFamilies((data ?? []) as CatalogRow[], 50);
      setState({ status: "done", families: grouped.families, total: grouped.total });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [term, scope]);
  return state;
}

function CheckMark({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" style={{ width: 24, height: 24, flexShrink: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: on ? ESPRESSO : CARD_WHITE, border: `1.5px solid ${on ? ESPRESSO : BORDER}` }}>
      {on && <Check size={14} color={WARM_WHITE} />}
    </span>
  );
}

function PickRows({ label, picks, pickedKeys, full, blockedKey, onToggle }: { label: string; picks: LookCandidate[]; pickedKeys: Set<string>; full: boolean; blockedKey: string | null; onToggle: (pick: LookCandidate) => void }) {
  return (
    <div role="group" aria-label={label} style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
      {picks.map((pick, index) => {
        const on = pickedKeys.has(pick.key);
        const name = candidateName(pick);
        const brand = pick.product?.brand ?? "";
        return (
          <React.Fragment key={pick.key}>
          <button
            type="button"
            role="checkbox"
            aria-checked={on}
            aria-disabled={(!on && full) || undefined}
            data-pick={pick.key}
            onClick={() => onToggle(pick)}
            aria-label={`${name}${pick.shade ? `, ${pick.shade}` : ""}`}
            style={{ width: "100%", minHeight: 56, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "none", border: "none", borderTop: index === 0 ? "none" : CARD_BORDER, textAlign: "left", cursor: !on && full ? "not-allowed" : "pointer", fontFamily: SANS }}
          >
            <Thumb src={pick.product?.image ?? null} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO, lineHeight: 1.3, overflowWrap: "anywhere" }}>{name}{pick.shade ? ` · ${pick.shade}` : ""}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: CAPTION }}>
                {brand || (pick.product ? "" : "Typed by you")}
                {pick.isPr && <span style={PR_MARK}>PR</span>}
              </span>
            </span>
            <CheckMark on={on} />
          </button>
          {full && !on && blockedKey === pick.key && <p role="alert" style={{ ...LIMIT_NOTE, margin: "0 12px 8px" }}>{LIMIT_TEXT}</p>}
          </React.Fragment>
        );
      })}
    </div>
  );
}

type StepCatalog = { status: "idle" | "loading" | "done" | "failed"; rows: CatalogRow[] };

/** Every active catalog row of one makeup step, for browsing by brand without typing. Read-only; kept per step. */
function useStepCatalog(slot: LookSlotKey | null): StepCatalog {
  const cache = React.useRef(new Map<LookSlotKey, CatalogRow[]>());
  const [state, setState] = React.useState<StepCatalog>({ status: "idle", rows: [] });
  React.useEffect(() => {
    if (!slot) { setState({ status: "idle", rows: [] }); return; }
    const filter = slotFilter(slot);
    if (!filter) { setState({ status: "done", rows: [] }); return; }
    const known = cache.current.get(slot);
    if (known) { setState({ status: "done", rows: known }); return; }
    let cancelled = false;
    setState({ status: "loading", rows: [] });
    void (async () => {
      const rows: CatalogRow[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("products").select(CATALOG_COLS).eq("is_active", true).or(filter).order("id").range(from, from + 999);
        if (cancelled) return;
        if (error) { console.error("step catalog read failed", error); setState({ status: "failed", rows: [] }); return; }
        rows.push(...((data ?? []) as CatalogRow[]));
        if ((data ?? []).length < 1000) break;
      }
      cache.current.set(slot, rows);
      setState({ status: "done", rows });
    })();
    return () => { cancelled = true; };
  }, [slot]);
  return state;
}

/** How much of the bottom of the screen the on-screen keyboard covers, so the tray can sit above it. */
function useKeyboardInset(): number {
  const [inset, setInset] = React.useState(0);
  React.useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => { viewport.removeEventListener("resize", update); viewport.removeEventListener("scroll", update); };
  }, []);
  return inset;
}

const isTextField = (node: EventTarget | null) => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;
function hideKeyboard() {
  const active = document.activeElement;
  if (isTextField(active)) (active as HTMLElement).blur();
}

/** Catalog products, one row per family: a single product ticks directly, a family opens its shade chips. */
function FamilyList({
  label, families, openKey, pickedKeys, full, blockedKey, toKey, onOpen, onPick, onDone,
}: {
  label: string;
  families: ProductFamily[];
  openKey: string | null;
  pickedKeys: Set<string>;
  full: boolean;
  blockedKey: string | null;
  toKey: (row: CatalogRow) => string;
  /** Opens a family's shades, or closes the open one. */
  onOpen: (key: string | null) => void;
  onPick: (row: CatalogRow, inFamily: boolean) => void;
  onDone: () => void;
}) {
  return (
    <div role="group" aria-label={label} style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
      {families.map((family, index) => {
        const single = family.variants.length === 1 ? family.variants[0] : undefined;
        const count = familyCountLabel(family);
        const pickedHere = family.variants.filter((row) => pickedKeys.has(toKey(row))).length;
        const open = openKey === family.key;
        const rowStyle: React.CSSProperties = { width: "100%", minHeight: 60, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "none", border: "none", textAlign: "left", cursor: "pointer", fontFamily: SANS };
        const text = (
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO, lineHeight: 1.3, overflowWrap: "anywhere" }}>
              {family.name}{count ? ` · ${count}` : single?.shade_name?.trim() ? ` · ${single.shade_name.trim()}` : ""}
            </span>
            <span style={{ display: "block", fontSize: 13, color: CAPTION }}>
              {family.brand}{pickedHere > 0 && !single ? `${family.brand ? " · " : ""}${pickedHere} picked` : ""}
            </span>
          </span>
        );
        return (
          <div key={family.key} style={{ borderTop: index === 0 ? "none" : CARD_BORDER }}>
            {single ? (
              <>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={pickedHere > 0}
                  aria-disabled={(pickedHere === 0 && full) || undefined}
                  onClick={() => onPick(single, false)}
                  style={rowStyle}
                >
                  <Thumb src={family.image} size={44} />
                  {text}
                  <CheckMark on={pickedHere > 0} />
                </button>
                {full && pickedHere === 0 && blockedKey === toKey(single) && <p role="alert" style={{ ...LIMIT_NOTE, margin: "0 12px 8px" }}>{LIMIT_TEXT}</p>}
              </>
            ) : (
              <button type="button" aria-expanded={open} onClick={() => (open ? onDone() : onOpen(family.key))} style={rowStyle}>
                <Thumb src={family.image} size={44} />
                {text}
                {open ? <ChevronDown size={18} color={CAPTION} aria-hidden="true" /> : <ChevronRight size={18} color={CAPTION} aria-hidden="true" />}
              </button>
            )}
            {open && !single && (
              <div style={{ padding: "0 12px 12px" }}>
                <ShadeChips
                  key={family.key}
                  label={`${family.name} ${family.allShades ? "shades" : "options"}`}
                  variants={family.variants}
                  isOn={(row) => pickedKeys.has(toKey(row))}
                  isBlocked={() => full}
                  note={full ? LIMIT_TEXT : null}
                  onPick={(row) => onPick(row, true)}
                />
                <button
                  type="button"
                  onClick={onDone}
                  aria-label={`Done with ${family.name}`}
                  style={{ marginTop: 10, minHeight: 44, padding: "0 20px", border: `1px solid ${ESPRESSO}`, borderRadius: 999, background: CARD_WHITE, color: ESPRESSO, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}
                >
                  Done
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

type AddTab = "all" | "shelf" | "last";
const ADD_TABS: readonly { key: AddTab; label: string }[] = [
  { key: "all", label: "All" }, { key: "shelf", label: "My Shelf" }, { key: "last", label: "Used last time" },
];
const NOTE: React.CSSProperties = { margin: "4px 0 10px", fontSize: 13, color: CAPTION, lineHeight: 1.5 };

export function LookAddProducts({
  userId, items, onToggle, onRemove, onNext, startSlot = null,
}: {
  userId: string;
  items: LookDraftItem[];
  /** The makeup step the "All" list opens scrolled to. */
  startSlot?: LookSlotKey | null;
  /** Checks a product into the look, or takes it out when it is already there. */
  onToggle: (pick: LookCandidate) => void;
  onRemove: (id: string) => void;
  onNext: () => void;
}) {
  const [tab, setTab] = React.useState<AddTab>("all");
  const [term, setTerm] = React.useState("");
  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const [freeOpen, setFreeOpen] = React.useState(false);
  const [freeName, setFreeName] = React.useState("");
  const [freeShade, setFreeShade] = React.useState("");

  const shelf = useShelfPicks(userId);
  const last = useLastLookPicks(userId);
  /** The makeup step being browsed; typing while it is set searches only that step ("In: Base ×"). */
  const [scope, setScope] = React.useState<LookSlotKey | null>(null);
  const [brand, setBrand] = React.useState<string | null>(null);
  /** Products added from search, browse or by name in this visit; they stay listed under their step even if unticked. */
  const [extras, setExtras] = React.useState<LookCandidate[]>([]);
  /** The product whose tap could not add because the look is full; the reason shows right under it. */
  const [blockedKey, setBlockedKey] = React.useState<string | null>(null);
  /** Where the makeup-order list should land after a pick. */
  const [jump, setJump] = React.useState<{ slot: LookSlotKey; key: string; n: number } | null>(null);
  /** The last shade added inside the open family; the list returns to it once the family is closed. */
  const pendingReturn = React.useRef<LookCandidate | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const scopeLabel = slotLabel(scope);
  const catalog = useCatalogSearch(tab === "all" ? term : "", scope);
  const pickedKeys = React.useMemo(() => new Set(items.map(lookPickKey)), [items]);
  const full = items.length >= LOOK_MAX_PRODUCTS;
  const searching = searchWords(term).join("").length >= 2;
  const browsing = tab === "all" && !!scope && !searching;
  const stepCatalog = useStepCatalog(browsing ? scope : null);
  const keyboardInset = useKeyboardInset();

  const variantPick = (row: CatalogRow) => candidate(toLookProduct(row), null, row.shade_name ?? "", false);
  const variantKey = (row: CatalogRow) => variantPick(row).key;
  // A product typed while a step is open lands in that step.
  const freePick = freeName.trim() ? candidate(null, freeName.trim(), freeShade, false, scope) : null;

  // The "All" list in makeup order: last-look products, then shelf products in "Using", then everything else that is
  // picked (from search, browse or typed), each once.
  const steps = React.useMemo(
    () => groupPicksByStep(
      last.picks,
      shelf.picks.filter((pick) => !pick.tried),
      [...items.map((item) => candidate(item.product, item.freeName, item.shade, item.isPr, item.slot)), ...extras],
    ),
    [last.picks, shelf.picks, items, extras],
  );
  const listsLoading = shelf.status === "loading" || last.status === "loading";
  const listsFailed = shelf.status === "failed" || last.status === "failed";

  const brands = React.useMemo(() => brandsByProductCount(stepCatalog.rows), [stepCatalog.rows]);
  const brandFamilies = React.useMemo(
    () => (brand ? groupProductFamilies(stepCatalog.rows.filter((row) => (row.brand ?? "").trim() === brand), Number.POSITIVE_INFINITY).families
      .sort((a, b) => a.name.localeCompare(b.name)) : []),
    [stepCatalog.rows, brand],
  );

  const startDone = React.useRef(false);
  React.useEffect(() => {
    if (!startSlot || startDone.current || listsLoading) return;
    startDone.current = true;
    panelRef.current?.querySelector(`[data-step="${startSlot}"]`)?.scrollIntoView({ block: "start" });
  }, [startSlot, listsLoading]);

  // After a pick the list is back in makeup order: land on the step, then make sure the new product itself is on screen.
  React.useEffect(() => {
    if (!jump) return;
    const panel = panelRef.current;
    panel?.querySelector(`[data-step="${jump.slot}"]`)?.scrollIntoView({ block: "start" });
    const row = [...(panel?.querySelectorAll<HTMLElement>("[data-pick]") ?? [])].find((node) => node.dataset["pick"] === jump.key);
    row?.scrollIntoView({ block: "nearest" });
  }, [jump]);

  /** Back to the makeup-order list at a step: typed text, step chip and keyboard all go. */
  const returnToList = (pick: Pick<LookCandidate, "slot" | "key">) => {
    pendingReturn.current = null;
    setTerm("");
    setScope(null);
    setBrand(null);
    setOpenKey(null);
    setTab("all");
    hideKeyboard();
    setJump({ slot: pick.slot, key: pick.key, n: Date.now() });
  };

  /** A tap in one of the lists: ticks or unticks; a full look says why nothing was added, right under the tap. */
  const toggleListed = (pick: LookCandidate) => {
    if (!pickedKeys.has(pick.key) && full) { setBlockedKey(pick.key); return; }
    setBlockedKey(null);
    onToggle(pick);
  };

  /** A tap on a product or shade found by search, browse or typed by name. */
  const pickFound = (pick: LookCandidate, inFamily: boolean) => {
    const on = pickedKeys.has(pick.key);
    if (!on && full) { setBlockedKey(pick.key); return; }
    setBlockedKey(null);
    onToggle(pick);
    if (on) return;
    setExtras((prev) => (prev.some((entry) => entry.key === pick.key) ? prev : [...prev, pick]));
    toast(`Added · ${candidateName(pick)}${pick.shade ? `, ${pick.shade}` : ""}`, { id: "look-added", duration: 2000 });
    // Inside a family several shades can be ticked; the list comes back when the family is closed.
    if (inFamily) pendingReturn.current = pick;
    else returnToList(pick);
  };

  const closeFamily = () => {
    if (pendingReturn.current) returnToList(pendingReturn.current);
    else setOpenKey(null);
  };

  const browseStep = (key: LookSlotKey) => {
    pendingReturn.current = null;
    setScope(key);
    setBrand(null);
    setTerm("");
    setOpenKey(null);
    hideKeyboard();
    // A step the catalog has no category for can only be filled by name.
    if (!slotFilter(key)) setFreeOpen(true);
    panelRef.current?.scrollTo({ top: 0 });
  };

  const allSteps = () => {
    const from = scope;
    pendingReturn.current = null;
    setScope(null);
    setBrand(null);
    setTerm("");
    setOpenKey(null);
    if (from) setJump({ slot: from, key: "", n: Date.now() });
  };

  const stepSection = (step: { key: LookSlotKey; label: string; picks: LookCandidate[] }) => (
    <section key={step.key} data-step={step.key} aria-label={step.label} style={{ marginBottom: 12, scrollMarginTop: 0 }}>
      <h3 style={{ position: "sticky", top: -16, zIndex: 1, margin: 0, background: WARM_WHITE }}>
        <button
          type="button"
          onClick={() => browseStep(step.key)}
          aria-label={`Browse ${step.label}`}
          style={{ width: "100%", minHeight: 44, padding: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, background: "none", border: "none", cursor: "pointer", fontFamily: SANS, textAlign: "left" }}
        >
          <span style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO }}>{step.label}</span>
          <span style={{ fontSize: 13, fontWeight: 400, color: ESPRESSO, textDecoration: "underline" }}>Browse ›</span>
        </button>
      </h3>
      {step.picks.length > 0
        ? <PickRows label={`${step.label} products`} picks={step.picks} pickedKeys={pickedKeys} full={full} blockedKey={blockedKey} onToggle={toggleListed} />
        : !listsLoading && !listsFailed && <p style={{ ...NOTE, margin: "0 0 4px" }}>Nothing on your shelf yet</p>}
    </section>
  );
  const freeTaken = !!freePick && pickedKeys.has(freePick.key);

  const listSection = (label: string, list: PickList, emptyText: string, showEmpty: boolean) => {
    const shown = list.picks.filter((pick) => matchesTerm(pick, term));
    if (list.status === "loading") return showEmpty ? <p role="status" style={NOTE}>Loading…</p> : null;
    if (list.status === "failed") return <p role="alert" style={{ ...NOTE, color: CRIMSON }}>Couldn't load {label}. Try again.</p>;
    if (shown.length === 0) return showEmpty ? <p style={NOTE}>{list.picks.length === 0 ? emptyText : "Nothing there matches that search."}</p> : null;
    return (
      <div style={{ marginBottom: 16 }}>
        {!showEmpty && <div style={{ ...SMALL_LABEL, marginTop: 0 }}>{label}</div>}
        <PickRows label={label} picks={shown} pickedKeys={pickedKeys} full={full} blockedKey={blockedKey} onToggle={toggleListed} />
      </div>
    );
  };

  return (
    <div
      // A tap anywhere but a text box puts the keyboard away; the padding keeps the tray above an open keyboard.
      onClick={(event) => { if (!isTextField(event.target)) hideKeyboard(); }}
      style={{ flex: 1, minHeight: 0, boxSizing: "border-box", paddingBottom: keyboardInset, display: "flex", flexDirection: "column", fontFamily: SANS }}
    >
      <div style={{ padding: "12px 16px 0", flexShrink: 0 }}>
        <div style={{ ...LOOK_INPUT, position: "relative", display: "flex", alignItems: "center", gap: 4, borderRadius: 999, padding: "0 12px 0 38px" }}>
          <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: CAPTION }} />
          {scope && scopeLabel && tab === "all" && (
            <button
              type="button"
              onClick={() => { if (searching) { setScope(null); setBrand(null); setOpenKey(null); } else allSteps(); }}
              aria-label={`Remove filter: ${scopeLabel}`}
              style={{ minHeight: 42, padding: 0, flexShrink: 0, display: "flex", alignItems: "center", background: "none", border: "none", cursor: "pointer", fontFamily: SANS }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 999, background: ESPRESSO, color: WARM_WHITE, fontSize: 13, whiteSpace: "nowrap" }}>
                In: {scopeLabel} <X size={12} aria-hidden="true" />
              </span>
            </button>
          )}
          <input
            ref={searchRef}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={scope && scopeLabel && tab === "all" ? `Search ${scopeLabel}` : "Search products or brands"}
            aria-label="Search products or brands"
            style={{ flex: 1, minWidth: 0, minHeight: 42, padding: 0, background: "transparent", border: "none", outline: "none", fontSize: 16, color: ESPRESSO, fontFamily: SANS }}
          />
        </div>
        {tab === "all" && <p style={{ ...NOTE, margin: "6px 2px 0" }}>Go top to bottom. Tick what you used.</p>}
        <div role="tablist" aria-label="Where to pick from" style={{ display: "flex", gap: 4, marginTop: 6, borderBottom: CARD_BORDER }}>
          {ADD_TABS.map((entry) => {
            const on = tab === entry.key;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={on}
                key={entry.key}
                onClick={() => { pendingReturn.current = null; setTab(entry.key); setScope(null); setBrand(null); setOpenKey(null); }}
                style={{ minHeight: 44, padding: "0 12px", background: "none", border: "none", borderBottom: `2px solid ${on ? ESPRESSO : "transparent"}`, color: on ? ESPRESSO : CAPTION, fontSize: 14, fontWeight: on ? 600 : 400, cursor: "pointer", fontFamily: SANS }}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={panelRef} role="tabpanel" aria-label={ADD_TABS.find((entry) => entry.key === tab)?.label} onTouchMove={hideKeyboard} onWheel={hideKeyboard} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}>
        {tab === "shelf" && listSection("My Shelf", shelf, "Your shelf has no products yet.", true)}
        {tab === "last" && listSection("Used last time", last, "You haven't posted a Look Tea yet.", true)}

        {tab === "all" && !searching && (
          <>
            {listsLoading && <p role="status" style={NOTE}>Loading…</p>}
            {listsFailed && <p role="alert" style={{ ...NOTE, color: CRIMSON }}>Couldn't load {shelf.status === "failed" ? "your shelf" : "your last look"}. Try again.</p>}
            {scope && scopeLabel
              ? (
                <section aria-label={`Browse ${scopeLabel}`}>
                  <button
                    type="button"
                    onClick={allSteps}
                    style={{ minHeight: 44, padding: "0 8px 0 0", display: "flex", alignItems: "center", gap: 2, background: "none", border: "none", color: ESPRESSO, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}
                  >
                    <ChevronLeft size={18} aria-hidden="true" /> All steps
                  </button>
                  <h3 style={{ margin: "4px 0 8px", fontSize: 15, fontWeight: 600, color: ESPRESSO }}>{scopeLabel}</h3>
                  {stepCatalog.status === "loading" && <p role="status" style={NOTE}>Loading…</p>}
                  {stepCatalog.status === "failed" && <p role="alert" style={{ ...NOTE, color: CRIMSON }}>Couldn't load {scopeLabel} products. Try again.</p>}
                  {stepCatalog.status === "done" && brands.length === 0 && (
                    <p style={NOTE}>The catalog has no {scopeLabel} products yet. Add yours by name below.</p>
                  )}
                  {brands.length > 0 && (
                    <div role="group" aria-label={`${scopeLabel} brands`} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                      {brands.map((entry) => {
                        const on = brand === entry.brand;
                        return (
                          <button
                            type="button"
                            key={entry.brand}
                            aria-pressed={on}
                            onClick={() => { pendingReturn.current = null; setBrand(on ? null : entry.brand); setOpenKey(null); }}
                            style={{ ...chipStyle(on), borderRadius: 999, fontSize: 14 }}
                          >
                            {entry.brand} <span style={{ color: on ? WARM_WHITE : CAPTION }}>{entry.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {brands.length > 0 && !brand && <p style={NOTE}>Tap a brand to see its {scopeLabel} products.</p>}
                  {brand && brandFamilies.length > 0 && (
                    <FamilyList
                      label={`${brand} ${scopeLabel} products`}
                      families={brandFamilies}
                      openKey={openKey}
                      pickedKeys={pickedKeys}
                      full={full}
                      blockedKey={blockedKey}
                      toKey={variantKey}
                      onOpen={setOpenKey}
                      onPick={(row, inFamily) => pickFound(variantPick(row), inFamily)}
                      onDone={closeFamily}
                    />
                  )}
                </section>
              )
              : steps.map((step) => stepSection(step))}
          </>
        )}
        {tab === "all" && searching && (
          <>
            {catalog.status === "loading" && catalog.families.length === 0 && <p role="status" style={NOTE}>Searching…</p>}
            {catalog.status === "failed" && <p role="alert" style={{ ...NOTE, color: CRIMSON }}>Couldn't load products. Try again.</p>}
            {catalog.status === "done" && catalog.families.length === 0 && (
              <p style={NOTE}>
                {scope && scopeLabel
                  ? (slotFilter(scope) ? `No ${scopeLabel} products match that search. Remove "In: ${scopeLabel}" to search everything.` : `The catalog has no ${scopeLabel} products yet. Remove "In: ${scopeLabel}" to search everything, or add yours by name below.`)
                  : "No products match that search."}
              </p>
            )}
            {catalog.families.length > 0 && (
              <FamilyList
                label="Search results"
                families={catalog.families}
                openKey={openKey}
                pickedKeys={pickedKeys}
                full={full}
                blockedKey={blockedKey}
                toKey={variantKey}
                onOpen={setOpenKey}
                onPick={(row, inFamily) => pickFound(variantPick(row), inFamily)}
                onDone={closeFamily}
              />
            )}
            {catalog.total > catalog.families.length && (
              <p style={{ ...NOTE, marginTop: 8 }}>Showing {catalog.families.length} of {catalog.total} products. Type more to narrow the list.</p>
            )}
          </>
        )}

        <div style={{ marginTop: 10 }}>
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
              <input value={freeShade} maxLength={80} onChange={(event) => setFreeShade(event.target.value)} placeholder="Shade (optional)" aria-label="Shade (optional)" style={{ ...LOOK_INPUT, marginBottom: 8 }} />
              {(!freePick || freeTaken || full) && (
                <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>
                  {!freePick ? "Type the product name" : freeTaken ? "That one is already picked" : LIMIT_TEXT}
                </div>
              )}
              <button
                type="button"
                disabled={!freePick || freeTaken || full}
                onClick={() => { if (!freePick || freeTaken || full) return; pickFound(freePick, false); setFreeName(""); setFreeShade(""); setFreeOpen(false); }}
                style={{ width: "100%", minHeight: 44, border: "none", borderRadius: 999, background: freePick && !freeTaken && !full ? ESPRESSO : NEUTRAL_FILL, color: freePick && !freeTaken && !full ? WARM_WHITE : DISABLED, fontSize: 14, fontWeight: 500, cursor: freePick && !freeTaken && !full ? "pointer" : "not-allowed", fontFamily: SANS }}
              >
                Add by name
              </button>
            </div>
          )}
        </div>
      </div>

      <div role="region" aria-label="Picked products" style={{ flexShrink: 0, borderTop: CARD_BORDER, background: WARM_WHITE, padding: "8px 16px 14px" }}>
        {items.length > 0 && (
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 }}>
            {items.map((item) => {
              const name = draftItemName(item);
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => onRemove(item.id)}
                  aria-label={`Remove ${name}${item.shade.trim() ? `, ${item.shade.trim()}` : ""}`}
                  style={{ position: "relative", width: 44, height: 44, flexShrink: 0, padding: 0, background: "none", border: "none", cursor: "pointer" }}
                >
                  {item.product?.image
                    ? <Thumb src={item.product.image} size={44} />
                    : <span style={{ width: 44, height: 44, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 8, border: CARD_BORDER, background: NEUTRAL_FILL, color: ESPRESSO, fontSize: 15, fontWeight: 600, fontFamily: SANS }}>{name.trim().charAt(0).toUpperCase()}</span>}
                  <span aria-hidden="true" style={{ position: "absolute", top: -2, right: -2, width: 16, height: 16, borderRadius: "50%", background: ESPRESSO, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <X size={10} color={WARM_WHITE} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {full && <p role="status" style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 500, color: CRIMSON }}>{LIMIT_TEXT}</p>}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span role="status" style={{ flex: 1, fontSize: 14, color: ESPRESSO, fontWeight: 500 }}>
            {items.length} picked
          </span>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={onNext}
            style={{ minHeight: 44, padding: "0 22px", border: "none", borderRadius: 999, background: items.length ? ESPRESSO : NEUTRAL_FILL, color: items.length ? WARM_WHITE : DISABLED, fontSize: 14, fontWeight: 500, cursor: items.length ? "pointer" : "not-allowed", fontFamily: SANS }}
          >
            Next ›
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Step 2: how was each one? ---------- */

export function LookRateProducts({
  items, onChange, onRemove, onBack, onDone,
}: {
  /** In slot order. */
  items: LookDraftItem[];
  onChange: (id: string, patch: Partial<LookDraftItem>) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
  onDone: () => void;
}) {
  const missing = lookRatingMissing(items.map((item) => ({ name: draftItemName(item), verdict: item.verdict })));
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", fontFamily: SANS }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}>
        {items.length === 0 && <p style={NOTE}>Nothing is picked. Go back to pick what you used.</p>}
        {items.length > 0 && (
          <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" }}>
            {items.map((item, index) => {
              const name = draftItemName(item);
              const shade = item.shade.trim();
              return (
                <section key={item.id} aria-label={`${name}${shade ? `, ${shade}` : ""}`} style={{ borderTop: index === 0 ? "none" : CARD_BORDER, padding: "10px 12px 12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <Thumb src={item.product?.image ?? null} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO, lineHeight: 1.3, overflowWrap: "anywhere" }}>{name}{shade ? ` · ${shade}` : ""}</span>
                      {item.product && <span style={{ display: "block", fontSize: 13, color: CAPTION }}>{slotLabel(item.slot)}</span>}
                    </span>
                    {!item.product && <SlotSelect value={item.slot} onChange={(slot) => onChange(item.id, { slot })} name={name} />}
                    <button type="button" onClick={() => onRemove(item.id)} aria-label={`Remove ${name}`} style={{ width: 44, height: 44, marginRight: -10, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer" }}>
                      <X size={16} color={CAPTION} aria-hidden="true" />
                    </button>
                  </div>
                  <LookVerdictChips short value={item.verdict} onChange={(verdict) => onChange(item.id, { verdict })} name={name}>
                    <button
                      type="button"
                      aria-pressed={item.isPr}
                      aria-label={`PR or gifted: ${name}`}
                      onClick={() => onChange(item.id, { isPr: !item.isPr })}
                      style={{ fontSize: 13, minHeight: 44, padding: "0 12px", borderRadius: 8, cursor: "pointer", fontFamily: SANS, fontWeight: 600, background: item.isPr ? ESPRESSO : CARD_WHITE, color: item.isPr ? WARM_WHITE : CAPTION, border: `1px ${item.isPr ? "solid" : "dashed"} ${item.isPr ? ESPRESSO : BORDER}` }}
                    >
                      PR
                    </button>
                  </LookVerdictChips>
                </section>
              );
            })}
          </div>
        )}
      </div>
      <div style={{ flexShrink: 0, borderTop: CARD_BORDER, background: WARM_WHITE, padding: "8px 16px 14px" }}>
        {missing && <div role="status" style={{ fontSize: 13, color: CRIMSON, marginBottom: 6 }}>{missing}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button type="button" onClick={onBack} style={{ minHeight: 44, padding: "0 14px 0 0", background: "none", border: "none", color: ESPRESSO, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
            ‹ Back
          </button>
          <button
            type="button"
            disabled={!!missing}
            onClick={onDone}
            style={{ flex: 1, minHeight: 44, border: "none", borderRadius: 999, background: missing ? NEUTRAL_FILL : ESPRESSO, color: missing ? DISABLED : WARM_WHITE, fontSize: 14, fontWeight: 500, cursor: missing ? "not-allowed" : "pointer", fontFamily: SANS }}
          >
            Done
          </button>
        </div>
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
