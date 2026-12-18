/* The Look Tea composer's picked products, two-step "Add products" flow and hashtag field (2026-12-13).
 * Everything shown comes from the catalog, the poster's own shelf or real hashtag usage; nothing is a stand-in.
 * Inputs use 16px text so phones do not zoom the page when one is focused. */
import * as React from "react";
import { useTrendData } from "@/lib/useTrendData";
import { trendHashtag, trendKey, trendSuggestions } from "@/lib/trends";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  BORDER, CAPTION, CARD_BORDER, CARD_WHITE, CRIMSON, DISABLED, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE,
} from "@/components/TalkPostCard";
import {
  LOOK_SLOTS, brandsByProductCount, draftItemName, lookReminderSteps, familyCountLabel, filterLookPicks, groupItemsBySlot, groupPicksByStep, groupProductFamilies, isLookCatalogProduct, isLookSlot,
  lookPickKey, lookRatingMissing, slotFilter, slotForLookPick, slotLabel, slotMatchesProduct, variantLabel, withHashtag,
  type CatalogRow, type LookDraftItem, type LookProduct, type LookSlotKey, type ProductFamily,
} from "@/lib/lookSlots";
import { buildSearchIndex, mostUsed, queryWords, searchCatalog, textMatchesQuery, type SearchHit } from "@/lib/lookSearch";

import { LOOK_VERDICTS, LOOK_HOW_LONG, toggleLookHowLong } from "@/lib/lookVerdicts";
import { canUseInThisOrder, moveRoutineItem, similarTargets } from "@/lib/postRoutine";
import { insteadOfChoices, type InsteadOfOption } from "@/lib/postInsteadOf";
/** One-tap labels for the rating step; the stored verdict stays the full wording. */
const SHORT_VERDICT: Record<(typeof LOOK_VERDICTS)[number], string> = {
  "Repurchased": "Repurchased", "Would buy again": "Buy again", "On the fence": "On the fence", "Wouldn't repurchase": "Wouldn't", "Just got it": "Just got it",
};

export const LOOK_INPUT: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", minHeight: 44, background: CARD_WHITE, border: CARD_BORDER, borderRadius: 10,
  padding: "10px 12px", fontSize: 16, color: ESPRESSO, outline: "none", fontFamily: SANS,
};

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
    slot: slotForLookPick(product?.category, product?.subcategory, slot),
  };
}

const candidateName = (pick: Pick<LookCandidate, "product" | "freeName">) => draftItemName(pick);

function matchesTerm(pick: LookCandidate, term: string): boolean {
  return textMatchesQuery(`${candidateName(pick)} ${pick.product?.name ?? ""} ${pick.product?.brand ?? ""} ${pick.shade}`, term);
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
      const grouped = groupProductFamilies(((data ?? []) as CatalogRow[]).filter((row) => isLookCatalogProduct(row.category, row.subcategory)), 1);
      setState({ status: "done", variants: (grouped.families[0]?.variants ?? []).filter((row) => !!row.shade_name?.trim()) });
    })();
    return () => { cancelled = true; };
  }, [brand, family]);
  return state;
}

function ShadeChips({
  label, variants, isOn, isDisabled, onPick,
}: {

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
      <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {shown.map((row) => {
          const on = isOn(row);
          const disabled = !on && !!isDisabled?.(row);
          return (
            <button type="button" key={row.id} aria-pressed={on} disabled={disabled} onClick={() => onPick(row)} style={chipStyle(on, disabled)}>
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
  items, selectedId, onSelect, onChange, onRemove, onAdd, hasPhotos, ratingsOptional = false,
}: {
  /** In slot order; an item's number on the photo is its place in this list. */
  items: LookDraftItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (id: string, patch: Partial<LookDraftItem>) => void;
  onRemove: (id: string) => void;
  /** Opens the Add products step, at a makeup step when one is given. */
  onAdd: (slot?: LookSlotKey) => void;
  hasPhotos: boolean;
  /** Someone else's link: a product may stay unrated. */
  ratingsOptional?: boolean;
}) {
  const groups = groupItemsBySlot(items);
  const empty = items.length === 0;
  // A reminder only, never a requirement: the makeup steps that still have nothing in them.
  const forgot = lookReminderSteps(items);
  const firstForgot = forgot[0];
  return (
    <section id="look-products" aria-label="What did you use?" style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO, marginBottom: 2 }}>What did you use?</div>
      <div style={{ fontSize: 13, color: CAPTION, marginBottom: 8 }}>{ratingsOptional ? "Optional. Only rate what you've used yourself." : "Optional. Each product you add needs a verdict."}</div>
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
                            <span style={{ fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 999, background: item.verdict ? (bad ? CRIMSON : ESPRESSO) : CARD_WHITE, color: item.verdict ? WARM_WHITE : (ratingsOptional ? CAPTION : CRIMSON), border: `1px solid ${item.verdict ? (bad ? CRIMSON : ESPRESSO) : (ratingsOptional ? BORDER : CRIMSON)}` }}>
                              {item.verdict ?? (ratingsOptional ? "Not rated" : "Pick a verdict")}{item.howLong ? ` · ${item.howLong}` : ""}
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
        onClick={() => onAdd()}
        style={{
          width: "100%", minHeight: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 999, fontSize: 14, fontWeight: 500,
          fontFamily: SANS, cursor: "pointer",
          background: empty ? ESPRESSO : CARD_WHITE, color: empty ? WARM_WHITE : ESPRESSO, border: `1px solid ${ESPRESSO}`,
        }}
      >
        {!empty && <Plus size={16} aria-hidden="true" />} Add products
      </button>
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
  return filterLookPicks(list).filter((pick) => (seen.has(pick.key) ? false : (seen.add(pick.key), true)));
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
        .select("id, product_post_items!inner(post_id)").eq("user_id", userId).eq("post_type", "look-tea")
        .order("created_at", { ascending: false }).limit(1);
      if (cancelled) return;
      if (postError) { console.error("last look read failed", postError); setState({ status: "failed", picks: [] }); return; }
      // The newest post that has products: a post without any (allowed since 2026-12-16) must not empty this tab.
      const postId = (posts as { id: string }[] | null)?.[0]?.id;
      if (!postId) { setState({ status: "done", picks: [] }); return; }
      const { data, error } = await supabase.from("product_post_items")
        .select(`position, slot, free_name, shade, is_pr, products!product_id(${CATALOG_COLS})`).eq("post_id", postId).order("position");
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

type UseRow = { post_id: string; position: number; slot: string | null; free_name: string | null; shade: string | null; is_pr: boolean; products: JoinedProduct };

/** The products in at least two of the poster's own Look Teas, most looks first, each with its usual shade. Read-only. */
function useMostUsedPicks(userId: string): PickList {
  const [state, setState] = React.useState<PickList>({ status: "loading", picks: [] });
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: posts, error: postError } = await supabase.from("product_posts")
        .select("id").eq("user_id", userId).eq("post_type", "look-tea").order("created_at", { ascending: false }).limit(200);
      if (cancelled) return;
      if (postError) { console.error("own looks read failed", postError); setState({ status: "failed", picks: [] }); return; }
      const ids = ((posts ?? []) as { id: string }[]).map((post) => post.id);
      if (ids.length < 2) { setState({ status: "done", picks: [] }); return; }
      const recency = new Map(ids.map((id, index) => [id, index]));
      const uses: Parameters<typeof mostUsed<LookCandidate>>[0] = [];
      for (let at = 0; at < ids.length; at += 50) {
        const chunk = ids.slice(at, at + 50);
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from("product_post_items")
            .select(`post_id, position, slot, free_name, shade, is_pr, products!product_id(${CATALOG_COLS})`)
            .in("post_id", chunk).order("post_id").order("position").range(from, from + 999);
          if (cancelled) return;
          if (error) { console.error("own look items read failed", error); setState({ status: "failed", picks: [] }); return; }
          for (const row of (data ?? []) as unknown as UseRow[]) {
            const product = joined(row.products);
            if (product && !isLookCatalogProduct(product.category, product.subcategory)) continue;
            const pick = product
              ? candidate(toLookProduct(product), null, row.shade ?? product.shade_name ?? "", row.is_pr, row.slot)
              : row.free_name?.trim() ? candidate(null, row.free_name.trim(), row.shade ?? "", row.is_pr, row.slot) : null;
            if (!pick) continue;
            // The product whatever its shade: brand + family for the catalog, the typed name otherwise.
            const identity = pick.product
              ? `c:${pick.product.brand.trim().toLowerCase()}|${(pick.product.familyName?.trim() || pick.product.name.trim()).toLowerCase()}`
              : `n:${(pick.freeName ?? "").toLowerCase()}`;
            uses.push({ product: identity, shade: pick.shade.toLowerCase(), postId: row.post_id, recency: recency.get(row.post_id) ?? ids.length, pick });
          }
          if ((data ?? []).length < 1000) break;
        }
      }
      setState({ status: "done", picks: uniquePicks(mostUsed(uses)) });
    })();
    return () => { cancelled = true; };
  }, [userId]);
  return state;
}

/** The products the poster saved, newest first. Read-only. */
function useSavedPicks(userId: string): PickList {
  const [state, setState] = React.useState<PickList>({ status: "loading", picks: [] });
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.from("saved_products")
        .select(`created_at, products(${CATALOG_COLS})`).eq("user_id", userId).order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) { console.error("saved products read failed", error); setState({ status: "failed", picks: [] }); return; }
      const next: LookCandidate[] = [];
      for (const row of (data ?? []) as unknown as { products: JoinedProduct }[]) {
        const product = joined(row.products);
        if (product) next.push(candidate(toLookProduct(product), null, product.shade_name ?? "", false));
      }
      setState({ status: "done", picks: uniquePicks(next) });
    })();
    return () => { cancelled = true; };
  }, [userId]);
  return state;
}

type CatalogState = { status: "loading" | "done" | "failed"; rows: CatalogRow[] };

/** The catalog as last read in this browser tab; search and browse work on it without a request per keystroke. */
let catalogMemo: { at: number; rows: CatalogRow[] } | null = null;
const CATALOG_FRESH_MS = 5 * 60 * 1000;

/** Every active catalog row, read once when the sheet opens (and again after five minutes). Read-only. */
function useCatalog(): CatalogState {
  const [state, setState] = React.useState<CatalogState>({ status: "loading", rows: [] });
  React.useEffect(() => {
    if (catalogMemo && Date.now() - catalogMemo.at < CATALOG_FRESH_MS) { setState({ status: "done", rows: catalogMemo.rows }); return; }
    let cancelled = false;
    void (async () => {
      const rows: CatalogRow[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("products").select(`${CATALOG_COLS}, aliases`).eq("is_active", true).order("id").range(from, from + 999);
        if (cancelled) return;
        if (error) { console.error("catalog read failed", error); setState({ status: "failed", rows: [] }); return; }
        rows.push(...((data ?? []) as CatalogRow[]).filter((row) => isLookCatalogProduct(row.category, row.subcategory)));
        if ((data ?? []).length < 1000) break;
      }
      catalogMemo = { at: Date.now(), rows };
      setState({ status: "done", rows });
    })();
    return () => { cancelled = true; };
  }, []);
  return state;
}

function CheckMark({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" style={{ width: 24, height: 24, flexShrink: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: on ? ESPRESSO : CARD_WHITE, border: `1.5px solid ${on ? ESPRESSO : BORDER}` }}>
      {on && <Check size={14} color={WARM_WHITE} />}
    </span>
  );
}

function PickRows({ label, picks, pickedKeys, onToggle }: { label: string; picks: LookCandidate[]; pickedKeys: Set<string>; onToggle: (pick: LookCandidate) => void }) {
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
            data-pick={pick.key}
            onClick={() => onToggle(pick)}
            aria-label={`${name}${pick.shade ? `, ${pick.shade}` : ""}`}
            style={{ width: "100%", minHeight: 56, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "none", border: "none", borderTop: index === 0 ? "none" : CARD_BORDER, textAlign: "left", cursor: "pointer", fontFamily: SANS }}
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
          </React.Fragment>
        );
      })}
    </div>
  );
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

type FamilyRowProps = {
  openKey: string | null;
  pickedKeys: Set<string>;
  toKey: (row: CatalogRow) => string;
  /** Opens a family's shades, or closes the open one. */
  onOpen: (key: string | null) => void;
  onPick: (row: CatalogRow, inFamily: boolean) => void;
  onDone: () => void;
};

const RESULT_ROW: React.CSSProperties = { width: "100%", minHeight: 60, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "none", border: "none", textAlign: "left", cursor: "pointer", fontFamily: SANS };
const RESULT_CARD: React.CSSProperties = { background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, overflow: "hidden" };

/** One catalog product: a single product ticks directly, a family opens its shade chips. */
function FamilyRow({ family, openKey, pickedKeys, toKey, onOpen, onPick, onDone }: FamilyRowProps & { family: ProductFamily }) {
  const single = family.variants.length === 1 ? family.variants[0] : undefined;
  const count = familyCountLabel(family);
  const pickedHere = family.variants.filter((row) => pickedKeys.has(toKey(row))).length;
  const open = openKey === family.key;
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
    <>
      {single ? (
        <button type="button" role="checkbox" aria-checked={pickedHere > 0} onClick={() => onPick(single, false)} style={RESULT_ROW}>
          <Thumb src={family.image} size={44} />
          {text}
          <CheckMark on={pickedHere > 0} />
        </button>
      ) : (
        <button type="button" aria-expanded={open} onClick={() => (open ? onDone() : onOpen(family.key))} style={RESULT_ROW}>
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
    </>
  );
}

/** Catalog products, one row per family (browse by brand). */
function FamilyList({ label, families, ...rest }: FamilyRowProps & { label: string; families: ProductFamily[] }) {
  return (
    <div role="group" aria-label={label} style={RESULT_CARD}>
      {families.map((family, index) => (
        <div key={family.key} style={{ borderTop: index === 0 ? "none" : CARD_BORDER }}>
          <FamilyRow family={family} {...rest} />
        </div>
      ))}
    </div>
  );
}

/** Search results: a shade row adds that shade with one tap; a family row opens its shades. */
function SearchResults({ hits, ...rest }: FamilyRowProps & { hits: SearchHit[] }) {
  return (
    <div role="group" aria-label="Search results" style={RESULT_CARD}>
      {hits.map((hit, index) => {
        const { family } = hit;
        const on = hit.kind === "shade" && rest.pickedKeys.has(rest.toKey(hit.row));
        return (
          <div key={`${hit.kind}:${hit.key}`} style={{ borderTop: index === 0 ? "none" : CARD_BORDER }}>
            {hit.kind === "shade" && family.variants.length > 1 ? (
              <button type="button" role="checkbox" aria-checked={on} onClick={() => rest.onPick(hit.row, false)} style={RESULT_ROW}>
                <Thumb src={hit.row.image_url ?? family.image} size={44} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: ESPRESSO, lineHeight: 1.3, overflowWrap: "anywhere" }}>{family.name} · {variantLabel(hit.row)}</span>
                  <span style={{ display: "block", fontSize: 13, color: CAPTION }}>{family.brand}</span>
                </span>
                <CheckMark on={on} />
              </button>
            ) : <FamilyRow family={family} {...rest} />}
          </div>
        );
      })}
    </div>
  );
}

type AddTab = "all" | "last" | "most" | "saved" | "shelf";
const ADD_TABS: readonly { key: AddTab; label: string }[] = [
  { key: "all", label: "All" }, { key: "last", label: "Last time" }, { key: "most", label: "Most used" },
  { key: "saved", label: "Saved" }, { key: "shelf", label: "Shelf" },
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
  const most = useMostUsedPicks(userId);
  const saved = useSavedPicks(userId);
  const catalog = useCatalog();
  /** The makeup step being browsed; typing while it is set searches only that step ("In: Base ×"). */
  const [scope, setScope] = React.useState<LookSlotKey | null>(null);
  const [brand, setBrand] = React.useState<string | null>(null);
  /** Products added from search, browse or by name in this visit; they stay listed under their step even if unticked. */
  const [extras, setExtras] = React.useState<LookCandidate[]>([]);
  /** Where the makeup-order list should land after a pick. */
  const [jump, setJump] = React.useState<{ slot: LookSlotKey; key: string; n: number } | null>(null);
  /** The last shade added inside the open family; the list returns to it once the family is closed. */
  const pendingReturn = React.useRef<LookCandidate | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const scopeLabel = slotLabel(scope);
  const pickedKeys = React.useMemo(() => new Set(items.map(lookPickKey)), [items]);
  // Results start at the first typed character; the list itself follows the typing 150ms behind.
  const searching = queryWords(term).length > 0;
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    if (!term.trim()) { setQuery(""); return; }
    const timer = window.setTimeout(() => setQuery(term), 150);
    return () => window.clearTimeout(timer);
  }, [term]);
  const index = React.useMemo(() => buildSearchIndex(catalog.rows), [catalog.rows]);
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
      filterLookPicks([...items.map((item) => candidate(item.product, item.freeName, item.shade, item.isPr, item.slot)), ...extras]),
    ),
    [last.picks, shelf.picks, items, extras],
  );
  const listsLoading = shelf.status === "loading" || last.status === "loading";
  const listsFailed = shelf.status === "failed" || last.status === "failed";

  // What the poster already has (shelf, last look, most used, saved) ranks above other matches.
  const ownedKeys = React.useMemo(
    () => new Set([...shelf.picks, ...last.picks, ...most.picks, ...saved.picks].map((pick) => pick.key)),
    [shelf.picks, last.picks, most.picks, saved.picks],
  );
  const results = React.useMemo(
    () => (tab === "all" && queryWords(query).length > 0
      ? searchCatalog(index, query, {
        keyOf: variantKey, owned: ownedKeys,
        ...(scope ? { inScope: (row: CatalogRow) => slotMatchesProduct(scope, row.category, row.subcategory) } : {}),
      })
      : null),
    // variantKey only reads its argument.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, query, index, ownedKeys, scope],
  );

  // Browsing a step: its product families with every shade they have, grouped under brands.
  const stepFamilies = React.useMemo(
    () => (scope ? index.map((entry) => entry.family).filter((family) => family.variants.some((row) => slotMatchesProduct(scope, row.category, row.subcategory))) : []),
    [index, scope],
  );
  const brands = React.useMemo(() => brandsByProductCount(stepFamilies.flatMap((family) => family.variants)), [stepFamilies]);
  const brandFamilies = React.useMemo(
    () => (brand ? stepFamilies.filter((family) => family.brand === brand).sort((a, b) => a.name.localeCompare(b.name)) : []),
    [stepFamilies, brand],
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

  /** A tap on a product or shade found by search, browse or typed by name. */
  const pickFound = (pick: LookCandidate, inFamily: boolean) => {
    const on = pickedKeys.has(pick.key);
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
        ? <PickRows label={`${step.label} products`} picks={step.picks} pickedKeys={pickedKeys} onToggle={onToggle} />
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
        <PickRows label={label} picks={shown} pickedKeys={pickedKeys} onToggle={onToggle} />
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
            placeholder={scope && scopeLabel && tab === "all" ? `Search ${scopeLabel}` : "Brand, product or shade"}
            aria-label="Search products or brands"
            style={{ flex: 1, minWidth: 0, minHeight: 42, padding: 0, background: "transparent", border: "none", outline: "none", fontSize: 16, color: ESPRESSO, fontFamily: SANS }}
          />
          {term && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={(event) => { event.stopPropagation(); pendingReturn.current = null; setTerm(""); setOpenKey(null); searchRef.current?.focus(); }}
              style={{ width: 44, height: 42, marginRight: -12, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer" }}
            >
              <span style={{ width: 20, height: 20, borderRadius: "50%", background: CAPTION, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <X size={12} color={WARM_WHITE} aria-hidden="true" />
              </span>
            </button>
          )}
        </div>
        {tab === "all" && <p style={{ ...NOTE, margin: "6px 2px 0" }}>Go top to bottom. Tick what you used.</p>}
        <div role="tablist" aria-label="Where to pick from" style={{ display: "flex", gap: 2, marginTop: 6, borderBottom: CARD_BORDER, overflowX: "auto", scrollbarWidth: "none" }}>
          {ADD_TABS.map((entry) => {
            const on = tab === entry.key;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={on}
                key={entry.key}
                onClick={() => { pendingReturn.current = null; setTab(entry.key); setScope(null); setBrand(null); setOpenKey(null); }}
                style={{ minHeight: 44, padding: "0 9px", flexShrink: 0, whiteSpace: "nowrap", background: "none", border: "none", borderBottom: `2px solid ${on ? ESPRESSO : "transparent"}`, color: on ? ESPRESSO : CAPTION, fontSize: 14, fontWeight: on ? 600 : 400, cursor: "pointer", fontFamily: SANS }}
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
        {tab === "most" && listSection("Most used", most, "Nothing is in two of your Look Teas yet.", true)}
        {tab === "saved" && listSection("Saved", saved, "You haven't saved any products yet.", true)}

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
                  {catalog.status === "loading" && <p role="status" style={NOTE}>Loading…</p>}
                  {catalog.status === "failed" && <p role="alert" style={{ ...NOTE, color: CRIMSON }}>Couldn't load {scopeLabel} products. Try again.</p>}
                  {catalog.status === "done" && brands.length === 0 && (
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
            {catalog.status === "loading" && <p role="status" style={NOTE}>Searching…</p>}
            {catalog.status === "failed" && <p role="alert" style={{ ...NOTE, color: CRIMSON }}>Couldn't load products. Try again.</p>}
            {catalog.status === "done" && results && results.hits.length === 0 && (
              <p style={NOTE}>
                {scope && scopeLabel
                  ? (slotFilter(scope) ? `No ${scopeLabel} products match that search. Remove "In: ${scopeLabel}" to search everything.` : `The catalog has no ${scopeLabel} products yet. Remove "In: ${scopeLabel}" to search everything, or add yours by name below.`)
                  : "No products match that search."}
              </p>
            )}
            {results && results.fuzzy && <p style={{ ...NOTE, marginTop: 0 }}>Nothing matches that exactly. These are the closest.</p>}
            {results && results.hits.length > 0 && (
              <SearchResults
                hits={results.hits}
                openKey={openKey}
                pickedKeys={pickedKeys}
                toKey={variantKey}
                onOpen={setOpenKey}
                onPick={(row, inFamily) => pickFound(variantPick(row), inFamily)}
                onDone={closeFamily}
              />
            )}
            {results && results.total > results.hits.length && (
              <p style={{ ...NOTE, marginTop: 8 }}>Showing {results.hits.length} of {results.total}. Type more to narrow the list.</p>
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
              {(!freePick || freeTaken) && (
                <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>
                  {!freePick ? "Type the product name" : "That one is already picked"}
                </div>
              )}
              <button
                type="button"
                disabled={!freePick || freeTaken}
                onClick={() => { if (!freePick || freeTaken) return; pickFound(freePick, false); setFreeName(""); setFreeShade(""); setFreeOpen(false); }}
                style={{ width: "100%", minHeight: 44, border: "none", borderRadius: 999, background: freePick && !freeTaken ? ESPRESSO : NEUTRAL_FILL, color: freePick && !freeTaken ? WARM_WHITE : DISABLED, fontSize: 14, fontWeight: 500, cursor: freePick && !freeTaken ? "pointer" : "not-allowed", fontFamily: SANS }}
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
  items, onChange, onRemove, onBack, onDone, ratingsOptional = false,
  routineOrder = null, routineEligibleIds = [], onRoutineOrderChange, insteadOfOptions = [],
}: {
  /** "In this order" (stage 3a): the routine's item ids in order, null when off. */
  routineOrder?: string[] | null;
  /** The Skincare-department items, in list order; the routine is offered when there are 2 or more. */
  routineEligibleIds?: string[];
  onRoutineOrderChange?: (order: string[] | null) => void;
  /** Recreation of a look (B3): the original look's catalog products, offered as "Instead of" per product. */
  insteadOfOptions?: InsteadOfOption[];
  /** In slot order. */
  items: LookDraftItem[];
  onChange: (id: string, patch: Partial<LookDraftItem>) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
  onDone: () => void;
  /** Someone else's link: ratings are optional, and tapping the chosen rating again clears it. */
  ratingsOptional?: boolean;
}) {
  const [howLongOpen, setHowLongOpen] = React.useState<ReadonlySet<string>>(() => new Set());
  const [similarOpen, setSimilarOpen] = React.useState<ReadonlySet<string>>(() => new Set());
  const [insteadOpen, setInsteadOpen] = React.useState<ReadonlySet<string>>(() => new Set());
  const similarDrafts = items.map((item) => ({ id: item.id, similarTo: item.similarTo ?? null }));
  const byId = new Map(items.map((item) => [item.id, item]));
  const toggleOpen = (set: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>, id: string) =>
    set((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const missing = lookRatingMissing(items.map((item) => ({ name: draftItemName(item), verdict: item.verdict })), ratingsOptional);
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", fontFamily: SANS }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}>
        {ratingsOptional && items.length > 0 && <p style={{ ...NOTE, margin: "0 0 10px" }}>Only rate what you've used yourself.</p>}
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
                  <LookVerdictChips short value={item.verdict} onChange={(verdict) => onChange(item.id, { verdict: ratingsOptional && verdict === item.verdict ? null : verdict })} name={name}>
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
                  <button type="button" aria-expanded={howLongOpen.has(item.id)} aria-label={`How long for ${name}`} onClick={() => setHowLongOpen((old) => { const next = new Set(old); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })} style={{ display: "block", minHeight: 44, border: "none", background: "transparent", padding: "0 2px", color: CAPTION, fontSize: 12, cursor: "pointer", fontFamily: SANS }}>
                    {item.howLong ? `How long · ${item.howLong}` : "+ How long"}
                  </button>
                  {howLongOpen.has(item.id) && <div role="group" aria-label={`How long for ${name}`} style={{ display: "flex", gap: 4, width: "100%" }}>
                    {LOOK_HOW_LONG.map((choice) => <button key={choice} type="button" aria-pressed={item.howLong === choice} onClick={() => onChange(item.id, { howLong: toggleLookHowLong(item.howLong, choice) })} style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "4px 2px", fontSize: 11, borderRadius: 999, border: `1px solid ${BORDER}`, background: item.howLong === choice ? ESPRESSO : CARD_WHITE, color: item.howLong === choice ? WARM_WHITE : CAPTION, cursor: "pointer", fontFamily: SANS }}>{choice}</button>)}
                  </div>}
                  {items.length > 1 && (() => {
                    // Stage 3a "Similar to": pick one other product on this post. An original (others point to it) has no targets.
                    const targets = similarTargets(similarDrafts, item.id);
                    const current = item.similarTo && byId.has(item.similarTo) ? byId.get(item.similarTo)! : null;
                    if (!targets.length && !current) return null;
                    return (
                      <>
                        <button type="button" aria-expanded={similarOpen.has(item.id)} aria-label={`Similar to, for ${name}`} onClick={() => toggleOpen(setSimilarOpen, item.id)} style={{ display: "block", minHeight: 44, border: "none", background: "transparent", padding: "0 2px", color: CAPTION, fontSize: 12, cursor: "pointer", fontFamily: SANS, textAlign: "left" }}>
                          {current ? `Similar to · ${draftItemName(current)}` : "+ Similar to"}
                        </button>
                        {similarOpen.has(item.id) && <div role="group" aria-label={`${name} is similar to`} style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {targets.map((targetId) => {
                            const target = byId.get(targetId)!;
                            const on = item.similarTo === targetId;
                            return <button key={targetId} type="button" aria-pressed={on} onClick={() => onChange(item.id, { similarTo: on ? null : targetId })} style={{ maxWidth: "100%", minHeight: 44, padding: "4px 12px", fontSize: 12, borderRadius: 999, border: `1px solid ${BORDER}`, background: on ? ESPRESSO : CARD_WHITE, color: on ? WARM_WHITE : CAPTION, cursor: "pointer", fontFamily: SANS, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{draftItemName(target)}</button>;
                          })}
                        </div>}
                      </>
                    );
                  })()}
                  {insteadOfOptions.length > 0 && (() => {
                    // Stage 3c "Instead of": which product of the original look this one replaces.
                    const choices = insteadOfChoices(insteadOfOptions, item.product?.id ?? null);
                    if (!choices.length && !item.insteadOf) return null;
                    return (
                      <>
                        <button type="button" aria-expanded={insteadOpen.has(item.id)} aria-label={`Instead of, for ${name}`} onClick={() => toggleOpen(setInsteadOpen, item.id)} style={{ display: "block", minHeight: 44, border: "none", background: "transparent", padding: "0 2px", color: CAPTION, fontSize: 12, cursor: "pointer", fontFamily: SANS, textAlign: "left" }}>
                          {item.insteadOf ? `Instead of · ${item.insteadOf.name}` : "+ Instead of"}
                        </button>
                        {insteadOpen.has(item.id) && <div role="group" aria-label={`${name} is instead of`} style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {choices.map((choice) => {
                            const on = item.insteadOf?.id === choice.id;
                            const label = choice.brand ? `${choice.brand} ${choice.name}` : choice.name;
                            return <button key={choice.id} type="button" aria-pressed={on} onClick={() => onChange(item.id, { insteadOf: on ? null : { id: choice.id, name: label } })} style={{ maxWidth: "100%", minHeight: 44, padding: "4px 12px", fontSize: 12, borderRadius: 999, border: `1px solid ${BORDER}`, background: on ? ESPRESSO : CARD_WHITE, color: on ? WARM_WHITE : CAPTION, cursor: "pointer", fontFamily: SANS, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</button>;
                          })}
                        </div>}
                      </>
                    );
                  })()}
                </section>
              );
            })}
          </div>
        )}
        {onRoutineOrderChange && canUseInThisOrder(routineEligibleIds.length) && (
          <section aria-label="In this order" style={{ marginTop: 14 }}>
            {!routineOrder ? (
              <button type="button" onClick={() => onRoutineOrderChange([...routineEligibleIds])} style={{ minHeight: 44, padding: "0 2px", border: "none", background: "transparent", color: ESPRESSO, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}>
                + In this order
              </button>
            ) : (
              <div style={{ background: CARD_WHITE, border: CARD_BORDER, borderRadius: 12, padding: "10px 12px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: ESPRESSO }}>In this order</span>
                  <button type="button" onClick={() => onRoutineOrderChange(null)} style={{ minHeight: 44, border: "none", background: "transparent", color: CAPTION, fontSize: 12, cursor: "pointer", fontFamily: SANS }}>Remove order</button>
                </div>
                <p style={{ ...NOTE, margin: "0 0 6px" }}>Put your skincare in the order you use it. AM and PM are optional.</p>
                {routineOrder.map((id, index) => {
                  const step = byId.get(id);
                  if (!step) return null;
                  const stepName = draftItemName(step);
                  return (
                    <div key={id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 0", borderTop: index === 0 ? "none" : CARD_BORDER }}>
                      <span aria-hidden="true" style={{ width: 22, height: 22, flexShrink: 0, borderRadius: "50%", background: ESPRESSO, color: WARM_WHITE, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{index + 1}</span>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: ESPRESSO, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{stepName}</span>
                      {(["AM", "PM"] as const).map((time) => {
                        const on = time === "AM" ? !!step.routineAm : !!step.routinePm;
                        return <button key={time} type="button" aria-pressed={on} aria-label={`${time} for ${stepName}`} onClick={() => onChange(id, time === "AM" ? { routineAm: !on } : { routinePm: !on })} style={{ minWidth: 44, minHeight: 44, padding: "0 8px", fontSize: 12, borderRadius: 999, border: `1px solid ${BORDER}`, background: on ? ESPRESSO : CARD_WHITE, color: on ? WARM_WHITE : CAPTION, cursor: "pointer", fontFamily: SANS }}>{time}</button>;
                      })}
                      <button type="button" disabled={index === 0} aria-label={`Move ${stepName} up`} onClick={() => onRoutineOrderChange(moveRoutineItem(routineOrder, id, -1))} style={{ width: 44, height: 44, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", cursor: index === 0 ? "default" : "pointer", opacity: index === 0 ? 0.35 : 1 }}>
                        <ArrowUp size={16} color={ESPRESSO} aria-hidden="true" />
                      </button>
                      <button type="button" disabled={index === routineOrder.length - 1} aria-label={`Move ${stepName} down`} onClick={() => onRoutineOrderChange(moveRoutineItem(routineOrder, id, 1))} style={{ width: 44, height: 44, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", cursor: index === routineOrder.length - 1 ? "default" : "pointer", opacity: index === routineOrder.length - 1 ? 0.35 : 1 }}>
                        <ArrowDown size={16} color={ESPRESSO} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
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
  // Stage 7: existing trends first, most used first; picking one adds its hashtag. Trends already joined by a
  // picked hashtag are not offered again.
  const trendData = useTrendData();
  const pickedTrendKeys = new Set(hashtags.map((tag) => trendKey(tag, trendData.seasonKeys)));
  const shownTrends = trendSuggestions(prefix, trendData.trends, trendData.aliases, trendData.seasonKeys, 5)
    .filter((trend) => !pickedTrendKeys.has(trendKey(trend.name, trendData.seasonKeys)));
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
      {shownTrends.length > 0 && (
        <div role="group" aria-label="Trends" style={{ marginTop: 10 }}>
          <div style={{ fontSize: 13, color: CAPTION, marginBottom: 6 }}>Trends</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {shownTrends.map((trend) => (
              <button
                type="button"
                key={trend.id}
                onClick={() => add(trendHashtag(trend.name))}
                style={{ minHeight: 44, padding: "0 14px", border: `1px solid ${ESPRESSO}`, borderRadius: 999, background: CARD_WHITE, color: ESPRESSO, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: SANS }}
              >
                {trend.name}{trend.postCount > 0 ? <span style={{ color: CAPTION, fontWeight: 400 }}> · {trend.postCount}</span> : null}
              </button>
            ))}
          </div>
        </div>
      )}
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
