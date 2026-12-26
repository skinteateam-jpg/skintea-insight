// Is the signed-in member an admin? Asked of the database about the caller only (current_user_is_admin). The
// profiles.is_admin column is not readable from a browser, so nobody can look up who the admins are.
import { supabase } from "@/integrations/supabase/client";

export async function isCurrentUserAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc("current_user_is_admin");
  if (error) console.error("admin check failed", error);
  return data === true;
}
