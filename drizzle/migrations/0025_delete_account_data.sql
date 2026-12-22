-- delete_account_data: removes everything a member posted, for tables with a user column but no foreign key to
-- auth.users. Called only by the app's server function (service role) with the caller's own verified user id,
-- before auth.admin.deleteUser. Idempotent migration; the function itself is re-runnable.

CREATE OR REPLACE FUNCTION public.delete_account_data(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'delete_account_data: a user id is required' USING ERRCODE = 'null_value_not_allowed';
  END IF;

  -- 0. Other members' "I tried this" posts that point at one of this member's tip posts. The foreign key would set
  --    tried_post_id to NULL, but product_posts_tried_needs_tip_check and product_posts_check_connections refuse a
  --    tried_result with no tip, which would block the whole delete. Detach them here first; the result is kept only
  --    when the post still sits on a tip page.
  UPDATE public.product_posts t
     SET tried_post_id = NULL,
         tried_result = CASE
           WHEN EXISTS (SELECT 1 FROM public.post_pages g WHERE g.id = t.page_id AND g.kind = 'tip') THEN t.tried_result
           ELSE NULL
         END
   WHERE t.user_id <> p_user
     AND t.tried_post_id IN (SELECT p.id FROM public.product_posts p WHERE p.user_id = p_user);

  -- 1. Their posts. Foreign keys remove the items, fires, comments, trend links and reports about them;
  --    shelf_items.source_post_id becomes NULL; the delete trigger removes the posts' updates.
  DELETE FROM public.product_posts WHERE user_id = p_user;

  -- 2. Their own rows elsewhere.
  DELETE FROM public.product_post_comments      WHERE user_id = p_user;  -- cascades replies and comment fires
  DELETE FROM public.product_post_fires         WHERE user_id = p_user;
  DELETE FROM public.product_post_comment_fires WHERE user_id = p_user;
  DELETE FROM public.saved_posts                WHERE user_id = p_user;
  DELETE FROM public.saved_looks                WHERE user_id = p_user;
  DELETE FROM public.saved_clinics              WHERE user_id = p_user;
  DELETE FROM public.treatment_logs             WHERE user_id = p_user;
  DELETE FROM public.quiz_responses             WHERE user_id = p_user;
  DELETE FROM public.post_votes                 WHERE user_id = p_user;
  DELETE FROM public.post_updates               WHERE user_id = p_user;
  DELETE FROM public.surgery_likes              WHERE user_id = p_user;  -- before their posts, so other posts' counts drop
  DELETE FROM public.surgery_comments           WHERE user_id = p_user;
  DELETE FROM public.surgery_saves              WHERE user_id = p_user;
  DELETE FROM public.surgery_posts              WHERE user_id = p_user;  -- cascades its comments, likes and saves
  DELETE FROM public.posting_blocks             WHERE user_id = p_user;

  -- 3. Shared rows stay, without their name on them.
  --    post_reports_reporter_or_email needs a reporter or an email, so a report with no email keeps its reporter id.
  UPDATE public.post_reports SET reporter_id = NULL WHERE reporter_id = p_user AND contact_email IS NOT NULL;
  UPDATE public.post_reports SET decided_by = NULL WHERE decided_by = p_user;
  UPDATE public.people SET created_by = NULL WHERE created_by = p_user;
  --    trends has a statement trigger that re-syncs every post, so only touch it when there is something to change.
  IF EXISTS (SELECT 1 FROM public.trends WHERE created_by = p_user) THEN
    UPDATE public.trends SET created_by = NULL WHERE created_by = p_user;
  END IF;
  UPDATE public.trend_tag_decisions SET decided_by = NULL WHERE decided_by = p_user;
  UPDATE public.posting_blocks SET created_by = NULL WHERE created_by = p_user;
  --    clinic_intent_has_identity needs a session or a user, so an event with no session keeps its user id.
  UPDATE public.clinic_intent_events SET user_id = NULL WHERE user_id = p_user AND session_id IS NOT NULL;

  -- 4. Pages they created that no remaining post points to. Pages other members' posts use stay as they are.
  DELETE FROM public.post_pages g
   WHERE g.created_by = p_user
     AND NOT EXISTS (SELECT 1 FROM public.product_posts p WHERE p.page_id = g.id);
END
$$;

COMMENT ON FUNCTION public.delete_account_data(uuid) IS
  'Deletes or detaches a member''s rows in tables with no foreign key to auth.users. Service role only; the app calls it with the caller''s own verified user id before deleting the auth user. Re-runnable.';

REVOKE ALL ON FUNCTION public.delete_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account_data(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';