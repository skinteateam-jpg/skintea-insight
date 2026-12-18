import { describe, expect, it } from "vitest";
import { inheritedTrend, isPastTrend, seasonWordKey, similarTrend, trendBasicKey, trendForSearch, trendHashtag, trendKey, trendSlug, trendSuggestions } from "@/lib/trends";

const SEASON = ["fall", "autumn", "winter", "spring", "summer", "holiday", "christmas", "halloween", "valentines", "datenight", "wedding", "prom", "nye"];
const T = (id: string, name: string, postCount = 0, lastPostAt: string | null = null) => ({ id, name, slug: trendSlug(name), createdAt: "2026-12-01T00:00:00Z", postCount, lastPostAt });

describe("trend keys (same as the database)", () => {
  it("matches the database results Lovable reported", () => {
    expect(trendKey("#ToastyMakeup", SEASON)).toBe("toasty");
    expect(trendKey("toasty fall", SEASON)).toBe("toasty");
    expect(trendKey("fallToastyLook", SEASON)).toBe("toasty");
    expect(trendKey("Date Night", SEASON)).toBe("");
    expect(trendKey("#a", SEASON)).toBe("");
    expect(trendBasicKey("Clean Girl Look")).toBe("cleangirl");
  });
  it("makes slugs, hashtags and season keys", () => {
    expect(trendSlug("Clean Girl")).toBe("clean-girl");
    expect(trendSlug("Café Glow!")).toBe("cafe-glow");
    expect(trendHashtag("Clean Girl")).toBe("#CleanGirl");
    expect(seasonWordKey("Date Night")).toBe("datenight");
  });
});

describe("trend helpers", () => {
  const trends = [T("t1", "Toasty", 4), T("t2", "Dolphin", 9), T("t3", "Tomato Girl", 1)];
  const aliases = [{ aliasKey: "toasted", trendId: "t1" }];
  it("past after 90 days without a post", () => {
    const now = new Date("2026-12-18T00:00:00Z");
    expect(isPastTrend("2026-09-01T00:00:00Z", "2026-01-01T00:00:00Z", now)).toBe(true);
    expect(isPastTrend("2026-12-01T00:00:00Z", "2026-01-01T00:00:00Z", now)).toBe(false);
    expect(isPastTrend(null, "2026-12-01T00:00:00Z", now)).toBe(false);
  });
  it("suggests by name or alias prefix, most used first", () => {
    expect(trendSuggestions("to", trends, aliases, SEASON).map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(trendSuggestions("#toasted", trends, aliases, SEASON).map((t) => t.id)).toEqual(["t1"]);
    expect(trendSuggestions("", trends, aliases, SEASON).map((t) => t.id)).toEqual(["t2", "t1", "t3"]);
  });
  it("finds the trend a search names exactly", () => {
    expect(trendForSearch("toasty makeup", trends, aliases, SEASON)?.id).toBe("t1");
    expect(trendForSearch("#Toasted", trends, aliases, SEASON)?.id).toBe("t1");
    expect(trendForSearch("toast", trends, aliases, SEASON)).toBeNull();
  });
  it("hints a similar trend for the admin, never more", () => {
    expect(similarTrend("toast", trends, aliases, SEASON)?.id).toBe("t1");
    expect(similarTrend("dolfin", trends, aliases, SEASON)?.id).toBe("t2");
    expect(similarTrend("glazeddonut", trends, aliases, SEASON)).toBeNull();
  });
  it("inherits the most common page trend", () => {
    expect(inheritedTrend(["a", "b", "b"])).toBe("b");
    expect(inheritedTrend([])).toBeNull();
  });
});

describe("trend keys: odd characters and season words in suggestions", () => {
  it("drops superscripts, fractions and roman numerals like the database", () => {
    expect(trendBasicKey("Toasty²")).toBe("toasty");
    expect(trendBasicKey("½ glow")).toBe("glow");
    expect(trendBasicKey("Ⅳ glow")).toBe("glow");
    expect(trendBasicKey("Glow 2026")).toBe("glow2026");
  });
  it("removes a season word from what is typed", () => {
    const trends = [T("t1", "Toasty", 4)];
    expect(trendSuggestions("fall toa", trends, [], SEASON).map((t) => t.id)).toEqual(["t1"]);
  });
});
