import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getHomeAccountData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId, claims } = context;
    // profiles.name is not client-readable (Names rule, 2026-09-17): the user's own name comes from their auth record.
    const meta = ((claims as any)?.user_metadata ?? {}) as Record<string, unknown>;
    const ownName = (meta.name ?? meta.full_name ?? null) as string | null;
    const [profileResult, quizResult, savedResult] = await Promise.all([
      supabase.from("profiles").select("skin_type").eq("user_id", userId).maybeSingle(),
      supabase.from("quiz_responses").select("derived_skin_type,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("saved_products").select("created_at,products(id,name,brand,image_url)").eq("user_id", userId).order("created_at", { ascending: false }),
    ]);
    if (profileResult.error) throw profileResult.error;
    if (quizResult.error) throw quizResult.error;
    if (savedResult.error) throw savedResult.error;
    return {
      userId,
      profile: profileResult.data ? { ...profileResult.data, name: ownName } : (ownName ? { name: ownName, skin_type: null } : null),
      quiz: quizResult.data,
      savedProducts: (savedResult.data ?? []).flatMap((row: any) => row.products ? [{ ...row.products, savedAt: row.created_at }] : []),
    };
  });

export const claimQuizResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { shareSlug: string; sessionId: string }) => data)
  .handler(async ({ data, context }) => {
    const { data: claimed, error } = await (context.supabase as any).rpc("claim_quiz_response", { p_share_slug: data.shareSlug, p_session_id: data.sessionId });
    if (error) throw error;
    return { claimed: Boolean(claimed) };
  });

// Delete account (Chi, 2026-12-21): the signed-in member deletes their own account and everything they posted.
// 1. delete_account_data(p_user) (SECURITY DEFINER, service_role only, migration 0025) removes their rows in tables
//    without a foreign key to auth.users and detaches shared rows (reports they filed, people and trends they added).
// 2. Their photos in post-photos/<user id>/ (post photos and their profile photo, avatar-*.jpg) are removed.
// 3. auth.admin.deleteUser removes the login; tables with ON DELETE CASCADE / SET NULL to auth.users follow.
// The caller can only delete themselves: the user id comes from the verified token, never from the request body.
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { confirm: string }) => data)
  .handler(async ({ data, context }) => {
    if (data.confirm !== "DELETE") throw new Error("Type DELETE to confirm.");
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { error: dataError } = await supabaseAdmin.rpc("delete_account_data", { p_user: userId });
    if (dataError) throw new Error(`Could not delete your data: ${dataError.message}`);

    for (const bucket of ["post-photos"]) {
      // Files sit directly under <user id>/; list in pages of 100 until empty.
      for (let round = 0; round < 50; round++) {
        const { data: files, error: listError } = await admin.storage.from(bucket).list(userId, { limit: 100 });
        if (listError || !files || files.length === 0) break;
        const paths = files.map((f: { name: string }) => `${userId}/${f.name}`);
        const { error: removeError } = await admin.storage.from(bucket).remove(paths);
        if (removeError) throw new Error(`Could not delete your photos: ${removeError.message}`);
      }
    }

    const { error: authError } = await admin.auth.admin.deleteUser(userId);
    if (authError) throw new Error(`Could not delete your login: ${authError.message}`);
    return { deleted: true };
  });
