/** Display-only labels. Stored skin types and legacy quiz keys stay unchanged. */
export const SKIN_TYPE_LABELS = {
  oily: "Oily",
  dry: "Dry",
  combination: "Combination",
  sensitive: "Sensitive",
  normal: "Normal",
} as const;

export type SkinTypeKey = keyof typeof SKIN_TYPE_LABELS;

const QUIZ_SKIN_TYPES: Record<string, SkinTypeKey> = {
  "glazed-donut": "oily",
  "main-character": "dry",
  "mood-board": "combination",
  unbothered: "sensitive",
  "desert-girl": "normal",
  combo: "combination",
};

export function normalizeSkinType(raw: string | null | undefined): SkinTypeKey | null {
  const key = (raw ?? "").trim().toLowerCase().replace(/ skin$/, "");
  if (Object.prototype.hasOwnProperty.call(SKIN_TYPE_LABELS, key)) return key as SkinTypeKey;
  return QUIZ_SKIN_TYPES[key] ?? null;
}

export function skinTypeLabel(raw: string | null | undefined, full = false): string | null {
  const key = normalizeSkinType(raw);
  return key ? `${SKIN_TYPE_LABELS[key]}${full ? " skin" : ""}` : null;
}

export const SKIN_TYPE_HELPER_TEXT: Record<SkinTypeKey, string> = {
  oily: "Skin can get shiny during the day.",
  dry: "Skin can feel tight and need extra moisture.",
  combination: "Oily in some areas, dry in others.",
  sensitive: "Skin can react easily. Keep care gentle and fragrance-free.",
  normal: "Skin tends to feel balanced and steady.",
};
