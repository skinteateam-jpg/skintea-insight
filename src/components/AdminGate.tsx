// Same check as the other admin pages: signed in and an admin, otherwise back to the home page.
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { isCurrentUserAdmin } from "@/lib/adminCheck";

export function useAdminGate(): boolean {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (!cancelled) navigate({ to: "/" }); return; }
      const isAdmin = await isCurrentUserAdmin();
      if (cancelled) return;
      if (!isAdmin) { navigate({ to: "/" }); return; }
      setAllowed(true);
    })();
    return () => { cancelled = true; };
  }, [navigate]);
  return allowed;
}
