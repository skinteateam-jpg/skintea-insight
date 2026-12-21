// How far people get in the post form (2026-12-20, Chi): opened → reached the rating step → posted. It answers one
// question after launch: do people quit at the rating step? If many do, ratings may become optional.
// Only the step and a random id for one opening of the form are recorded: never who, never what they wrote.

export const FORM_STEPS = ["open", "rate", "posted"] as const;
export type FormStep = (typeof FORM_STEPS)[number];

export type FunnelCounts = { opened: number; rated: number; ratedPosted: number; posted: number };

/** Plain counts and the share who left at the rating step. Null shares until there are enough openings (20). */
export function funnelSummary(counts: FunnelCounts): { quitAtRating: number | null; postedShare: number | null } {
  const enough = counts.opened >= 20;
  return {
    quitAtRating: enough && counts.rated > 0 ? Math.round(((counts.rated - Math.min(counts.ratedPosted, counts.rated)) / counts.rated) * 100) : null,
    postedShare: enough ? Math.round((counts.posted / counts.opened) * 100) : null,
  };
}
