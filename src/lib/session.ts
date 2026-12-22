// The signed-in user's id and email; userId is undefined while loading and null when signed out.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useSessionUser(): { userId: string | null | undefined; email: string | null } {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setUserId(data.session?.user?.id ?? null);
      setEmail(data.session?.user?.email ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
      setEmail(session?.user?.email ?? null);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);
  return { userId, email };
}
