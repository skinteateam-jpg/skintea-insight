import { describe, expect, it } from "vitest";
import { cleanProductQuery, isQuestionPost, mentionedLabel, mostMentioned } from "@/lib/postAnswers";

describe("answers", () => {
  it("knows a question post", () => {
    expect(isQuestionPost("D1")).toBe(true);
    expect(isQuestionPost("D2")).toBe(false);
    expect(isQuestionPost(null)).toBe(false);
  });
  it("counts products in answers, not replies, with used it for counted ratings", () => {
    const rows = mostMentioned([
      { productId: "a", verdict: "Would buy again", parentId: null },
      { productId: "a", verdict: null, parentId: null },
      { productId: "a", verdict: "Just got it", parentId: null },
      { productId: "b", verdict: "Repurchased", parentId: null },
      { productId: "b", verdict: "Repurchased", parentId: "x" },
      { productId: null, verdict: null, parentId: null },
    ]);
    expect(rows).toEqual([{ productId: "a", answers: 3, usedIt: 1 }, { productId: "b", answers: 1, usedIt: 1 }]);
    expect(mentionedLabel(rows[0])).toBe("3 answers · 1 used it");
    expect(mentionedLabel(rows[1])).toBe("1 answer · 1 used it");
  });
  it("cleans a product search", () => {
    expect(cleanProductQuery("  rhode, (glazing)% milk ")).toBe("rhode glazing milk");
    expect(cleanProductQuery("Dr. Jart+")).toBe("Dr Jart");
  });
});
