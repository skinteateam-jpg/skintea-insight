import { describe, expect, it } from "vitest";
import { LOOK_VERDICTS, PRODUCT_VERDICTS, isCountedVerdict, LOOK_HOW_LONG, toggleLookHowLong } from "@/lib/lookVerdicts";
describe("Look Tea usage", () => {
  it("excludes Just got it from both sides of any verdict tally", () => {
    const used = [...PRODUCT_VERDICTS].filter(isCountedVerdict);
    expect(["Just got it", ...PRODUCT_VERDICTS, "Just got it"].filter(isCountedVerdict)).toEqual(used);
    expect(isCountedVerdict("Just got it")).toBe(false);
    expect(isCountedVerdict(null)).toBe(false);
    expect(isCountedVerdict("unknown")).toBe(false);
    expect(used).toHaveLength(4);
    expect(LOOK_VERDICTS).toEqual([...PRODUCT_VERDICTS, "Just got it"]);
  });
  it.each(LOOK_HOW_LONG)("sets and clears %s on a second tap", (choice) => {
    expect(toggleLookHowLong(null, choice)).toBe(choice);
    expect(toggleLookHowLong(choice, choice)).toBeNull();
  });
});
