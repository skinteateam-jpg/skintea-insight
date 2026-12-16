/** Product Talk's used-product verdicts stay separate from Look Tea's not-yet-used option. */
export const PRODUCT_VERDICTS = ["Repurchased", "Would buy again", "On the fence", "Wouldn't repurchase"] as const;
export const LOOK_VERDICTS = [...PRODUCT_VERDICTS, "Just got it"] as const;
export type LookTeaVerdict = (typeof LOOK_VERDICTS)[number];
export const NEGATIVE_VERDICTS = new Set<string>(["Wouldn't repurchase"]);
export const NOT_YET_USED_VERDICTS = ["Just got it"] as const;
/** All verdict tallies must gate BOTH numerator and denominator through this function. */
export function isCountedVerdict(verdict: string | null | undefined): boolean {
  return PRODUCT_VERDICTS.some((value) => value === verdict);
}
export const LOOK_HOW_LONG = ["First try", "2 weeks", "1 month", "3+ months", "Used it up"] as const;
export type LookHowLong = (typeof LOOK_HOW_LONG)[number];
export function toggleLookHowLong(current: LookHowLong | null, choice: LookHowLong): LookHowLong | null {
  return current === choice ? null : choice;
}
