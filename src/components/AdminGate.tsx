// Same check as the other admin pages: signed in and profiles.is_admin, otherwise back to the home page.
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useAdminGate(): boolean {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (!cancelled) navigate({ to: "/" }); return; }
      const { data: profile } = await supabase.from("profiles").select("is_admin").eq("user_id", user.id).maybeSingle();
      if (cancelled) return;
      if (!(profile as any)?.is_admin) { navigate({ to: "/" }); return; }
      setAllowed(true);
    })();
    return () => { cancelled = true; };
  }, [navigate]);
  return allowed;
}
