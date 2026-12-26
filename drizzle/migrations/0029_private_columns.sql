-- private columns (owner approval: Chi, 2026-12-26). Idempotent. No rows change.

-- 1. Comments and products of a post follow the post: a hidden post hides them too (its author and admins still see them).
DROP POLICY IF EXISTS "Anyone can read post comments" ON public.product_post_comments;
CREATE POLICY "Anyone can read post comments" ON public.product_post_comments FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.product_posts p WHERE p.id = product_post_comments.post_id));
DROP POLICY IF EXISTS "Anyone can read post items" ON public.product_post_items;
CREATE POLICY "Anyone can read post items" ON public.product_post_items FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.product_posts p WHERE p.id = product_post_items.post_id));

-- 2. Surgery comments are anonymous: nobody can read who wrote one.
REVOKE SELECT ON public.surgery_comments FROM PUBLIC, anon, authenticated;
REVOKE SELECT (user_id) ON public.surgery_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, post_id, content, created_at) ON public.surgery_comments TO anon, authenticated;
CREATE OR REPLACE FUNCTION public.my_surgery_comment_ids(p_post uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT c.id FROM public.surgery_comments c WHERE c.post_id = p_post AND c.user_id = auth.uid()
$fn$;
REVOKE ALL ON FUNCTION public.my_surgery_comment_ids(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_surgery_comment_ids(uuid) TO authenticated;

-- 3. Clinic reviews: nobody can read which member wrote one, or whether they agreed to show their name.
REVOKE SELECT ON public.clinic_reviews FROM PUBLIC, anon, authenticated;
REVOKE SELECT (user_id, display_name_public) ON public.clinic_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, clinic_id, treatment_id, skin_type, body, agree_count, created_at, field_provenance, surprised_by, wish_known)
  ON public.clinic_reviews TO anon, authenticated;

-- 4. Surgery likes: a member reads only their own. The public total is surgery_posts.likes_count.
DROP POLICY IF EXISTS "Surgery likes viewable by everyone" ON public.surgery_likes;
DROP POLICY IF EXISTS "Members read their own surgery likes" ON public.surgery_likes;
CREATE POLICY "Members read their own surgery likes" ON public.surgery_likes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 5. Who is an admin is not readable. Admin rules ask current_user_is_admin() instead of reading the column as the caller.
DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname, qual, with_check FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') || coalesce(with_check, '')) ~ 'is_admin'
      AND (coalesce(qual, '') || coalesce(with_check, '')) !~ 'current_user_is_admin'
  LOOP
    IF coalesce(regexp_replace(r.qual, '\s+', ' ', 'g'), 'x') !~ '^(x|\(EXISTS \( SELECT 1 FROM profiles p WHERE \(\(p\.user_id = auth\.uid\(\)\) AND (\(p\.is_admin = true\)|p\.is_admin)\)\)\))$'
       OR coalesce(regexp_replace(r.with_check, '\s+', ' ', 'g'), 'x') !~ '^(x|\(EXISTS \( SELECT 1 FROM profiles p WHERE \(\(p\.user_id = auth\.uid\(\)\) AND (\(p\.is_admin = true\)|p\.is_admin)\)\)\))$' THEN
      RAISE EXCEPTION 'policy "%" on % is not a plain admin rule', r.policyname, r.tablename;
    END IF;
    EXECUTE format('ALTER POLICY %I ON public.%I %s %s', r.policyname, r.tablename,
      CASE WHEN r.qual IS NOT NULL THEN 'USING ((SELECT public.current_user_is_admin()))' ELSE '' END,
      CASE WHEN r.with_check IS NOT NULL THEN 'WITH CHECK ((SELECT public.current_user_is_admin()))' ELSE '' END);
  END LOOP;
END $do$;
REVOKE SELECT (is_admin) ON public.profiles FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';