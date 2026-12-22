// Hook behind the "Your skin type" row on /products and /browse. Reads storage after hydration only, so the
// server and the first client render agree (no chip active, plain label).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { parseSkinParam } from "@/lib/skinSearch";
import {
  dismissSkinQuestion, isSkinFilterOff, isSkinQuestionDismissed, readSavedSkinType, saveSkinType, setSkinFilterOff,
} from "@/lib/skinPick";
import type { SkinTypeKey } from "@/lib/skinTypes";

export type SkinPick = {
  /** False until browser storage has been read. */
  ready: boolean;
  /** The saved type (browser first, then the signed-in profile), whether or not the filter is on. */
  saved: SkinTypeKey | null;
  /** The filter was switched off in this tab by tapping the active chip. */
  off: boolean;
  /** Nothing saved and the question not dismissed yet. */
  showQuestion: boolean;
  pick: (skin: SkinTypeKey) => void;
  clear: () => void;
  dismissQuestion: () => void;
};

export function useSkinPick(): SkinPick {
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<SkinTypeKey | null>(null);
  const [off, setOff] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const local = readSavedSkinType();
    setSaved(local);
    setOff(isSkinFilterOff());
    setDismissed(isSkinQuestionDismissed());
    if (local) {
      setReady(true);
      return;
    }
    // Nothing in this browser: a signed-in member's own profile is the fallback. Reading it writes nothing.
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const userId = data.session?.user.id;
        if (userId) {
          const { data: row, error } = await supabase.from("profiles").select("skin_type").eq("user_id", userId).maybeSingle();
          if (error) console.error("skin type profile read failed", error);
          const fromProfile = parseSkinParam(row?.skin_type);
          if (!cancelled && fromProfile) setSaved(fromProfile);
        }
      } catch (error) {
        console.error("skin type profile read failed", error);
      }
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const pick = useCallback((skin: SkinTypeKey) => {
    saveSkinType(skin);
    setSkinFilterOff(false);
    setSaved(skin);
    setOff(false);
    // Signed in: the member's own profile follows, the same way the quiz result page saves it.
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return;
        const result = await supabase.from("profiles").update({ skin_type: skin } as never).eq("user_id", data.user.id);
        if (result.error) console.error("Failed to save skin type to profile", result.error);
      } catch (error) {
        console.error("Failed to save skin type to profile", error);
      }
    })();
  }, []);

  // Clearing only switches the filter off here. The saved type and the profile stay as they are.
  const clear = useCallback(() => {
    setSkinFilterOff(true);
    setOff(true);
  }, []);

  const dismissQuestion = useCallback(() => {
    dismissSkinQuestion();
    setDismissed(true);
  }, []);

  return { ready, saved, off, showQuestion: ready && !saved && !dismissed, pick, clear, dismissQuestion };
}
