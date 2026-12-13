import { describe, expect, it } from "vitest";
import { buildSearchIndex, mostUsed, normalizeSearchText, searchCatalog, textMatchesQuery, type SearchHit } from "@/lib/lookSearch";
import type { CatalogRow } from "@/lib/lookSlots";

let n = 0;
const row = (brand: string, family: string, shade: string | null, extra: Partial<CatalogRow> = {}): CatalogRow => ({
  id: `id-${String(++n).padStart(3, "0")}`, name: shade ? `${family} (${shade})` : family, brand, image_url: null,
  shade_name: shade, size_variant: null, product_family_name: family, ...extra,
});

const catalog: CatalogRow[] = [
  row("Rhode", "Pocket Blush", "Juice Box"),
  row("Rhode", "Pocket Blush", "Piggy"),
  row("Rhode", "Pocket Blush", "Sleepy Girl"),
  row("Rhode", "Glazing Milk", null),
  row("Armani Beauty", "Luminous Silk Natural Glow Blurring Foundation", "5.5 - Light Medium, Cool Peach", { aliases: ["Luminous Silk Foundation"] }),
  row("Armani Beauty", "Luminous Silk Natural Glow Blurring Foundation", "5.25 - Light, Neutral", { aliases: ["Luminous Silk Foundation"] }),
  row("Armani Beauty", "Luminous Silk Natural Glow Blurring Foundation", "5.5 - Light Medium, Cool Peach", { size_variant: "18 mL" }),
  row("Armani Beauty", "Luminous Silk Hydrating & Brightening Concealer", "5.5 - Medium, Peach"),
  row("Armani Beauty", "Luminous Silk Hydrating & Brightening Concealer", "6 - Medium, Golden"),
  row("Armani Beauty", "Luminous Silk Natural Glow Blurring Foundation", "15.5 - Very Deep, Cool Red"),
  row("Juice Beauty", "Phyto-Pigments Flawless Serum", "Sand"),
  row("Juice Beauty", "Phyto-Pigments Flawless Serum", "Cream"),
];
const index = buildSearchIndex(catalog);
const keyOf = (r: CatalogRow) => r.id;
const show = (hit: SearchHit) => hit.kind === "shade" ? `${hit.family.name} · ${hit.row.shade_name ?? ""}` : `${hit.family.name} [family]`;
const find = (term: string, owned?: Set<string>) => searchCatalog(index, term, owned ? { keyOf, owned } : { keyOf });

describe("look search", () => {
  it("ignores case, accents, punctuation and dashes, and keeps the dot inside a number", () => {
    expect(normalizeSearchText("L'Oréal  Phyto-Pigments, 5.5 - Light.")).toBe("loreal phyto pigments 5.5 light");
  });

  it("'rhode juice' finds the shade row Pocket Blush · Juice Box, one tap", () => {
    expect(find("rhode juice").hits.map(show)).toEqual(["Pocket Blush · Juice Box"]);
    expect(find("JUICE  rhode").hits.map(show)).toEqual(["Pocket Blush · Juice Box"]);
    expect(find("juice-box rho").hits.map(show)).toEqual(["Pocket Blush · Juice Box"]);
  });

  it("'armani 5.5' finds shade 5.5 of the foundation and the concealer, once each, and not 5.25", () => {
    expect(find("armani 5.5").hits.map(show)).toEqual([
      "Luminous Silk Hydrating & Brightening Concealer · 5.5 - Medium, Peach",
      "Luminous Silk Natural Glow Blurring Foundation · 5.5 - Light Medium, Cool Peach",
    ]);
  });

  it("a query that matches only the product returns the family, also through an alias", () => {
    expect(find("luminous silk").hits.map(show)).toEqual([
      "Luminous Silk Hydrating & Brightening Concealer [family]",
      "Luminous Silk Natural Glow Blurring Foundation [family]",
    ]);
    expect(find("silk foundation").hits.map(show)).toEqual(["Luminous Silk Natural Glow Blurring Foundation [family]"]);
    expect(find("glazing").hits.map(show)).toEqual(["Glazing Milk · "]);
  });

  it("starts at the first letter and ranks exact shade matches first, then what the poster owns", () => {
    expect(find("j").hits.map(show)).toEqual(["Phyto-Pigments Flawless Serum [family]", "Pocket Blush · Juice Box"]);
    expect(find("juice").hits.map(show)).toEqual(["Pocket Blush · Juice Box", "Phyto-Pigments Flawless Serum [family]"]);
    const concealer = catalog.find((r) => r.shade_name === "6 - Medium, Golden");
    expect(find("luminous", new Set([concealer?.id ?? ""])).hits.map(show)[0]).toBe("Luminous Silk Hydrating & Brightening Concealer [family]");
    const piggy = catalog.find((r) => r.shade_name === "Piggy");
    expect(find("rhode", new Set([piggy?.id ?? ""])).hits.map(show)).toEqual(["Pocket Blush [family]", "Glazing Milk · "]);
  });

  it("limits to a makeup step when asked", () => {
    const inScope = (r: CatalogRow) => r.brand === "Rhode";
    expect(searchCatalog(index, "juice", { keyOf, inScope }).hits.map(show)).toEqual(["Pocket Blush · Juice Box"]);
  });

  it("tolerates a small typo only when nothing matches as typed", () => {
    const typo = find("rhode juce");
    expect(typo.fuzzy).toBe(true);
    expect(typo.hits.map(show)).toEqual(["Pocket Blush · Juice Box"]);
    expect(find("armni 5.5").hits).toHaveLength(2);
    expect(find("rhode juice").fuzzy).toBe(false);
    expect(find("zzzz").hits).toEqual([]);
  });

  it("matches the flat lists the same way", () => {
    expect(textMatchesQuery("Pocket Blush Rhode Juice Box", "juice rhode")).toBe(true);
    expect(textMatchesQuery("Pocket Blush Rhode Juice Box", "juice piggy")).toBe(false);
  });
});

describe("most used", () => {
  const use = (product: string, shade: string, postId: string, recency: number) => ({ product, shade, postId, recency, pick: `${product}/${shade}` });
  it("keeps products in two or more looks, most looks first, with the usual shade", () => {
    expect(mostUsed([
      use("blush", "piggy", "p1", 0),
      use("blush", "juice box", "p2", 1), use("blush", "juice box", "p3", 2),
      use("foundation", "5.5", "p1", 0), use("foundation", "5.5", "p2", 1),
      use("mascara", "", "p1", 0),
      use("gloss", "a", "p3", 2), use("gloss", "b", "p3", 2),
    ])).toEqual(["blush/juice box", "foundation/5.5"]);
  });
  it("breaks a shade tie with the most recent look", () => {
    expect(mostUsed([use("blush", "piggy", "p2", 1), use("blush", "juice box", "p1", 0)])).toEqual(["blush/juice box"]);
  });
});
