// Records one step of the post form (see postFormFunnel.ts). Kept apart so the counting rules stay pure and tested.
import { supabase } from "@/integrations/supabase/client";
import type { FormStep } from "@/lib/postFormFunnel";

/** Records a step; never throws and never slows the form (the row is not read back). */
export function logFormStep(sessionId: string, step: FormStep): void {
  try {
    void (supabase as any).from("post_form_events").insert({ session_id: sessionId, step }).then(
      (res: { error: unknown }) => { if (res.error) console.warn("form step not recorded", step); },
      () => {},
    );
  } catch {
    /* recording must never break posting */
  }
}

/** Openings of the form, openings that reached the rating step, of those how many posted, and all posts. */
