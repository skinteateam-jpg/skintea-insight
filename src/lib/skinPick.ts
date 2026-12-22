// The visitor's own skin type pick (2026-12-22). Browser storage only; every access is wrapped because storage
// can be blocked. Call these from effects and event handlers, never during render.
//
// Precedence when reading (first that holds one of the five types):
//   1. skintea_skin_type: the latest explicit choice (a chip tapped in search, or the last quiz, which writes it too)
//   2. skintea.quizResult: a quiz result saved before this key was written
// The signed-in profile is only a fallback for a browser that holds neither (see useSkinPick).
import { parseSkinParam } from "@/lib/skinSearch";
import { normalizeSkinType, type SkinTypeKey } from "@/lib/skinTypes";

export const SKIN_PICK_KEY = "skintea_skin_type";
const QUIZ_RESULT_KEY = "skintea.quizResult";
const QUESTION_DISMISSED_KEY = "skintea_skin_question_dismissed";
/** Per tab: "the skin type filter is off here", set by tapping the active chip. Never touches the saved type. */
const FILTER_OFF_KEY = "skintea_skin_filter_off";

function read(storage: "local" | "session", key: string): string | null {
  try {
    return (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

function write(storage: "local" | "session", key: string, value: string | null): void {
  try {
    const store = storage === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    // Storage is blocked: the choice lives for this page only.
  }
}

/** Pure: which stored value wins. `picked` is skintea_skin_type, `quizRaw` the stored quiz result JSON. */
export function resolveSavedSkinType(picked: string | null, quizRaw: string | null): SkinTypeKey | null {
  const explicit = parseSkinParam(picked);
  if (explicit) return explicit;
  if (!quizRaw) return null;
  try {
    const parsed = JSON.parse(quizRaw) as { skinType?: unknown } | null;
    return typeof parsed?.skinType === "string" ? normalizeSkinType(parsed.skinType) : null;
  } catch {
    return null;
  }
}

export function readSavedSkinType(): SkinTypeKey | null {
  if (typeof window === "undefined") return null;
  return resolveSavedSkinType(read("local", SKIN_PICK_KEY), read("local", QUIZ_RESULT_KEY));
}

export function saveSkinType(skin: SkinTypeKey): void {
  write("local", SKIN_PICK_KEY, skin);
}

export function isSkinQuestionDismissed(): boolean {
  return read("local", QUESTION_DISMISSED_KEY) === "1";
}

export function dismissSkinQuestion(): void {
  write("local", QUESTION_DISMISSED_KEY, "1");
}

export function isSkinFilterOff(): boolean {
  return read("session", FILTER_OFF_KEY) === "1";
}

export function setSkinFilterOff(off: boolean): void {
  write("session", FILTER_OFF_KEY, off ? "1" : null);
}
