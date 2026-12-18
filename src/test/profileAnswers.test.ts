import { describe, expect, it } from "vitest";
import { helpfulLabel, helpfulTotal, knowsAbout, recommendedCounts, recommendedLabel, sortAnswers } from "@/lib/profileAnswers";

const a = (id: string, productId: string | null, verdict: string | null, category: string | null, createdAt = "2026-12-01") => ({ id, productId, verdict, category, createdAt });

describe("profile answers", () => {
  it("helpful total and label", () => {
    const fires = new Map([["1", 3], ["2", 2]]);
    expect(helpfulTotal(fires, ["1", "2", "3"])).toBe(5);
    expect(helpfulLabel(5)).toBe("5 found helpful");
    expect(helpfulLabel(0)).toBeNull();
  });
  it("sorts by fires then newest", () => {
    const fires = new Map([["b", 2]]);
    expect(sortAnswers([a("a", null, null, null, "2026-12-03"), a("b", null, null, null), a("c", null, null, null, "2026-12-05")], fires).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
  it("knows about counts used products and own posts only", () => {
    const answers = [a("1", "p", "Would buy again", "Lip"), a("2", "q", "Just got it", "Skincare"), a("3", null, null, null), a("4", "r", null, "Eye Makeup")];
    expect(knowsAbout(answers, ["Lip", "Base Makeup", null])).toEqual(["Lip", "Base Makeup"]);
  });
  it("recommended counts only positive ratings", () => {
    const counts = recommendedCounts([a("1", "p", "Repurchased", null), a("2", "p", "Would buy again", null), a("3", "p", "On the fence", null)]);
    expect(counts.get("p")).toBe(2);
    expect(recommendedLabel(2)).toBe("Recommended in 2 answers");
    expect(recommendedLabel(1)).toBe("Recommended in 1 answer");
    expect(recommendedLabel(undefined)).toBeNull();
  });
});
