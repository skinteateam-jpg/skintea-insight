// "I do makeup professionally" (profiles.is_makeup_pro) is the owner's private setting.
// Since migration 0024 (2026-12-21) no browser can read the column; the owner reads it only through the
// SECURITY DEFINER function my_makeup_pro(), which answers for auth.uid() alone. The owner still writes it
// with a normal UPDATE of their own profile row.
import { supabase } from "@/integrations/supabase/client";

/** The signed-in user's own setting; null when it cannot be read. */
export async function fetchOwnMakeupPro(_userId: string): Promise<boolean | null> {
  const rpc = await supabase.rpc("my_makeup_pro");
  if (!rpc.error) return rpc.data === true;
  console.error("makeup setting read failed", rpc.error);
  return null;
}
