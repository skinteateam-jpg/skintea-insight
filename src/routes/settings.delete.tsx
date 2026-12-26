import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { deleteMyAccount } from "@/lib/account.functions";
import { S, SettingsShell, useSessionUser } from "@/components/SettingsParts";

export const Route = createFileRoute("/settings/delete")({
  component: DeleteAccount,
  head: () => ({ meta: [{ title: "Delete account · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// Chi, 2026-12-21: deleting an account deletes everything the member posted too. It cannot be undone.
function DeleteAccount() {
  const { userId } = useSessionUser();
  const navigate = useNavigate();
  const del = useServerFn(deleteMyAccount);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "deleting" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const ready = typed === "DELETE";

  async function run() {
    if (!ready || state === "deleting") return;
    setState("deleting"); setErr(null);
    try {
      const result: unknown = await del({ data: { confirm: "DELETE" } });
      // A refused sign-in comes back as a 401 Response, not an error: only { deleted: true } means it happened.
      if (!(result && typeof result === "object" && (result as { deleted?: unknown }).deleted === true)) {
        throw new Error("Your sign-in has expired. Sign in again, then try again. Nothing was deleted.");
      }
    } catch (e: any) {
      setState("error");
      setErr(e?.message ?? "Something went wrong.");
      return;
    }
    // The login no longer exists; clear this device's session.
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    toast("Your account was deleted.");
    navigate({ to: "/" }).catch(() => {});
  }

  return (
    <SettingsShell title="Delete account" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "24px 16px", display: "grid", gap: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>This deletes your account for good.</div>
        <div style={{ fontSize: 14, lineHeight: 1.55 }}>
          Everything goes with it: your posts and their photos, comments and answers, ratings, My Shelf, Gift Me,
          What I've done, saved items, your skin quiz result and your username. It can't be undone.
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          <label htmlFor="confirm-delete" style={{ fontSize: 13, fontWeight: 700 }}>Type DELETE to confirm</label>
          <input id="confirm-delete" value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off"
            style={{ minHeight: 48, boxSizing: "border-box", padding: "0 14px", border: `1px solid ${S.line}`, borderRadius: 10, background: "#fff", color: S.ink, fontFamily: S.font, fontSize: 16, minWidth: 0 }} />
        </div>
        <button type="button" onClick={() => void run()} disabled={!ready || state === "deleting"}
          style={{ minHeight: 48, borderRadius: 10, border: "none", background: ready ? S.accent : "#D9CEC4", color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700, cursor: ready ? "pointer" : "default" }}>
          {state === "deleting" ? "Deleting…" : "Delete my account"}
        </button>
        {state === "error" && <div role="alert" style={{ fontSize: 13, color: S.accent }}>{err} Try again.</div>}
      </div>
    </SettingsShell>
  );
}
