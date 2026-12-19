-- Stage 8: reports and takedowns.

-- Helper: is the caller an admin (profiles.is_admin)? Needed because anon has no SELECT on
-- profiles.is_admin, so a policy that read that column directly would fail every signed-out read.
CREATE OR REPLACE FUNCTION public.current_user_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.is_admin
  );
$$;
REVOKE ALL ON FUNCTION public.current_user_is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_is_admin() TO anon, authenticated, service_role;

-- A. Hidden state on posts.
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS hidden_at timestamptz NULL;
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS hidden_reason text NULL;
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_hidden_reason_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_hidden_reason_check
  CHECK (hidden_reason IS NULL OR hidden_reason IN ('copyright','privacy','spam','other'));

-- B. Visibility: the one public SELECT policy (was USING (true)).
ALTER POLICY "Anyone can read product posts" ON public.product_posts
  USING (
    hidden_at IS NULL
    OR user_id = (select auth.uid())
    OR (select public.current_user_is_admin())
  );

-- C. Only an admin or the service role may hide or unhide.
CREATE OR REPLACE FUNCTION public.product_posts_hidden_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  v_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_changed := NEW.hidden_at IS NOT NULL OR NEW.hidden_reason IS NOT NULL;
  ELSE
    v_changed := NEW.hidden_at IS DISTINCT FROM OLD.hidden_at
              OR NEW.hidden_reason IS DISTINCT FROM OLD.hidden_reason;
  END IF;
  IF v_changed
     AND NOT public.current_user_is_admin()
     AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only an admin can hide or unhide a post';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS product_posts_hidden_guard ON public.product_posts;
CREATE TRIGGER product_posts_hidden_guard
  BEFORE INSERT OR UPDATE OF hidden_at, hidden_reason ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_hidden_guard();

-- D. Reports.
CREATE TABLE IF NOT EXISTS public.post_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.product_posts(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('copyright','privacy','spam','other')),
  details text NULL CHECK (details IS NULL OR length(details) <= 1000),
  contact_email text NULL CHECK (
    contact_email IS NULL
    OR (length(contact_email) <= 254 AND contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  ),
  reporter_id uuid NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','hidden','dismissed')),
  decided_by uuid NULL,
  decided_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT post_reports_reporter_or_email CHECK (reporter_id IS NOT NULL OR contact_email IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS post_reports_one_pending_per_reporter
  ON public.post_reports (post_id, reporter_id)
  WHERE reporter_id IS NOT NULL AND status = 'pending';
CREATE INDEX IF NOT EXISTS post_reports_status_created_idx ON public.post_reports (status, created_at);
CREATE INDEX IF NOT EXISTS post_reports_post_id_idx ON public.post_reports (post_id);

REVOKE ALL ON public.post_reports FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.post_reports TO anon, authenticated;
GRANT SELECT, UPDATE ON public.post_reports TO authenticated;
GRANT ALL ON public.post_reports TO service_role;
ALTER TABLE public.post_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can report a post" ON public.post_reports;
CREATE POLICY "Anyone can report a post" ON public.post_reports
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND decided_by IS NULL
    AND decided_at IS NULL
    AND (reporter_id IS NULL OR reporter_id = (select auth.uid()))
    AND ((select auth.uid()) IS NOT NULL OR reporter_id IS NULL)
  );
DROP POLICY IF EXISTS "Admins read reports" ON public.post_reports;
CREATE POLICY "Admins read reports" ON public.post_reports
  FOR SELECT TO authenticated
  USING ((select public.current_user_is_admin()));
DROP POLICY IF EXISTS "Admins decide reports" ON public.post_reports;
CREATE POLICY "Admins decide reports" ON public.post_reports
  FOR UPDATE TO authenticated
  USING ((select public.current_user_is_admin()))
  WITH CHECK ((select public.current_user_is_admin()));

-- E. Posting pauses.
CREATE TABLE IF NOT EXISTS public.posting_blocks (
  user_id uuid PRIMARY KEY,
  reason text NULL,
  created_by uuid NULL,
  created_at timestamptz DEFAULT now()
);
REVOKE ALL ON public.posting_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.posting_blocks TO authenticated;
GRANT ALL ON public.posting_blocks TO service_role;
ALTER TABLE public.posting_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage posting blocks" ON public.posting_blocks;
CREATE POLICY "Admins manage posting blocks" ON public.posting_blocks
  FOR ALL TO authenticated
  USING ((select public.current_user_is_admin()))
  WITH CHECK ((select public.current_user_is_admin()));

-- F. A paused account cannot post. SECURITY DEFINER: members cannot read posting_blocks.
CREATE OR REPLACE FUNCTION public.product_posts_block_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.posting_blocks b WHERE b.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Posting is paused for this account';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS product_posts_block_guard ON public.product_posts;
CREATE TRIGGER product_posts_block_guard
  BEFORE INSERT ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_block_guard();

-- G. Admin: hide or unhide a post.
CREATE OR REPLACE FUNCTION public.admin_set_post_hidden(p_post_id uuid, p_hidden boolean, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  UPDATE public.product_posts
  SET hidden_at = CASE WHEN p_hidden THEN now() ELSE NULL END,
      hidden_reason = CASE WHEN p_hidden THEN p_reason ELSE NULL END
  WHERE id = p_post_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Post not found';
  END IF;

  IF p_hidden THEN
    UPDATE public.post_reports
    SET status = 'hidden', decided_by = auth.uid(), decided_at = now()
    WHERE post_id = p_post_id AND status = 'pending';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_post_hidden(uuid, boolean, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_post_hidden(uuid, boolean, text) TO authenticated;

-- H. Admin: dismiss a report.
CREATE OR REPLACE FUNCTION public.admin_dismiss_report(p_report_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  UPDATE public.post_reports
  SET status = 'dismissed', decided_by = auth.uid(), decided_at = now()
  WHERE id = p_report_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_dismiss_report(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_dismiss_report(uuid) TO authenticated;

-- I. Admin: hidden posts per account.
CREATE OR REPLACE FUNCTION public.admin_report_strikes(p_user_ids uuid[])
RETURNS TABLE(user_id uuid, hidden_posts integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  RETURN QUERY
  SELECT p.user_id, count(*)::int
  FROM public.product_posts p
  WHERE p.user_id = ANY (coalesce(p_user_ids, '{}'::uuid[]))
    AND p.hidden_at IS NOT NULL
  GROUP BY p.user_id;
END $$;
REVOKE ALL ON FUNCTION public.admin_report_strikes(uuid[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_report_strikes(uuid[]) TO authenticated;

-- J.
NOTIFY pgrst, 'reload schema';