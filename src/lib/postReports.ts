// Reports and takedowns (stage 8, 2026-12-18). Pure.
// Anyone can report a post, members and people without an account (a photo's owner, say); without an account they
// leave an email so Skintea can reply. Admins hide (never delete) a post, so a mistake can be undone; a hidden post
// is readable only by its author and admins. Someone whose posts keep being hidden can be stopped from posting.
export const REPORT_REASONS = [
  { value: "copyright", label: "It's my photo or video" },
  { value: "privacy", label: "It shows me without my permission" },
  { value: "spam", label: "Spam" },
  { value: "other", label: "Something else" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export function reportReasonLabel(value: string | null | undefined): string {
  return REPORT_REASONS.find((reason) => reason.value === value)?.label ?? "Report";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const REPORT_DETAILS_MAX = 1000;

/** What is still missing before a report can be sent, or null when it can go. */
export function reportProblem(input: { reason: string | null; details: string; email: string; signedIn: boolean }): string | null {
  if (!input.reason) return "Pick a reason.";
  if (input.details.length > REPORT_DETAILS_MAX) return `Keep it under ${REPORT_DETAILS_MAX} characters.`;
  if (!input.signedIn && !EMAIL.test(input.email.trim())) return "Add an email so we can reply.";
  if (input.email.trim() && (input.email.trim().length > 254 || !EMAIL.test(input.email.trim()))) return "Check the email address.";
  if ((input.reason === "copyright" || input.reason === "privacy") && !input.details.trim()) return "Tell us a little about it (for example, where you posted it first).";
  return null;
}

/** For the admin queue: "2 posts hidden before" or null. */
export function strikeLabel(hiddenPosts: number | undefined): string | null {
  if (!hiddenPosts) return null;
  return `${hiddenPosts} ${hiddenPosts === 1 ? "post" : "posts"} hidden before`;
}
