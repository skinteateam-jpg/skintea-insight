// "I do makeup professionally" (profiles.is_makeup_pro) is the owner's private setting.
// Since migration 0024 (2026-12-21) no browser can read the column; the owner reads it only through the
// SECURITY DEFINER function my_makeup_pro(), which answers for auth.uid() alone. The owner still writes it
// with a normal UPDATE of their own profile row.
import { supabase } from "@/integrations/supabase/client";

/** The signed-in user's own setting; null when it cannot be read. */
export async function fetchOwnMakeupPro(userId: string): Promise<boolean | null> {
  const rpc = await (supabase as any).rpc("my_makeup_pro");
  if (!rpc.error) return rpc.data === true;
  // Before migration 0024 the function does not exist yet (PGRST202): read the column as before.
  if (rpc.error.code === "PGRST202" || rpc.error.code === "42883") {
    const old = await (supabase as any).from("profiles").select("is_makeup_pro").eq("user_id", userId).maybeSingle();
    if (!old.error) return old.data?.is_makeup_pro === true;
  }
  console.error("makeup setting read failed", rpc.error);
  return null;
}
