-- 1. Trend totals count only posts that are not hidden.
CREATE OR REPLACE FUNCTION public.trend_summaries()
 RETURNS TABLE(id uuid, name text, slug text, created_at timestamp with time zone, post_count integer, last_post_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT t.id, t.name, t.slug, t.created_at, count(p.id)::int, max(p.created_at)
  FROM public.trends t
  LEFT JOIN public.product_post_trends pt ON pt.trend_id = t.id
  LEFT JOIN public.product_posts p ON p.id = pt.post_id AND p.hidden_at IS NULL
  GROUP BY t.id
  ORDER BY count(p.id) DESC, t.name;
$function$;

-- 2. Hashtag counts and suggestions ignore hidden posts.
CREATE OR REPLACE FUNCTION public.product_post_hashtags(p_prefix text DEFAULT NULL::text, p_days integer DEFAULT NULL::integer, p_limit integer DEFAULT 8)
 RETURNS TABLE(hashtag text, post_count integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT t.tag, count(DISTINCT t.post_id)::integer
  FROM (
    SELECT p.id AS post_id, lower(btrim(ltrim(btrim(h), '#'))) AS tag
    FROM public.product_posts p
    CROSS JOIN LATERAL unnest(p.hashtags) AS h
    WHERE p.hidden_at IS NULL
      AND (p_days IS NULL OR p.created_at >= now() - make_interval(days => p_days))
  ) t
  WHERE t.tag <> ''
    AND (
      p_prefix IS NULL
      OR strpos(t.tag, lower(btrim(ltrim(btrim(p_prefix), '#')))) = 1
    )
  GROUP BY t.tag
  ORDER BY 2 DESC, 1
  LIMIT least(greatest(coalesce(p_limit, 8), 1), 50);
$function$;

-- 3. Trend candidates ignore hidden posts.
CREATE OR REPLACE FUNCTION public.trend_candidates(p_min_users integer DEFAULT 5, p_days integer DEFAULT 30)
 RETURNS TABLE(tag_key text, sample_tag text, user_count integer, post_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.user_id = auth.uid() AND pr.is_admin = true) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  RETURN QUERY
  SELECT x.k, min(x.tag), count(DISTINCT x.user_id)::int, count(DISTINCT x.post_id)::int
  FROM (
    SELECT p.id AS post_id, p.user_id, btrim(ltrim(btrim(h), '#')) AS tag, public.trend_key(h) AS k
    FROM public.product_posts p CROSS JOIN LATERAL unnest(coalesce(p.hashtags, '{}'::text[])) AS h
    WHERE p.created_at >= now() - make_interval(days => p_days)
      AND p.hidden_at IS NULL
  ) x
  WHERE x.k <> ''
    AND NOT EXISTS (SELECT 1 FROM public.trends t WHERE t.name_key = x.k)
    AND NOT EXISTS (SELECT 1 FROM public.trend_aliases a WHERE a.alias_key = x.k)
    AND NOT EXISTS (SELECT 1 FROM public.trend_tag_decisions d WHERE d.tag_key = x.k)
  GROUP BY x.k
  HAVING count(DISTINCT x.user_id) >= p_min_users
  ORDER BY 3 DESC, 1;
END $function$;

-- 4a. One pending report per post per email, for reports sent without signing in.
CREATE UNIQUE INDEX IF NOT EXISTS post_reports_one_pending_per_email
  ON public.post_reports (post_id, lower(contact_email))
  WHERE reporter_id IS NULL AND status = 'pending';

-- 4c. Lookup for the daily limit per email.
CREATE INDEX IF NOT EXISTS post_reports_anon_email_created_idx
  ON public.post_reports (lower(contact_email), created_at)
  WHERE reporter_id IS NULL;

-- 4b. Limits on reports sent without signing in.
CREATE OR REPLACE FUNCTION public.post_reports_anon_limit_guard() RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (
    SELECT count(*) FROM public.post_reports r
    WHERE r.reporter_id IS NULL
      AND lower(r.contact_email) = lower(NEW.contact_email)
      AND r.created_at >= now() - interval '24 hours'
  ) >= 10 THEN
    RAISE EXCEPTION 'Too many reports from this email today' USING ERRCODE = 'P0001';
  END IF;

  IF (
    SELECT count(*) FROM public.post_reports r
    WHERE r.post_id = NEW.post_id
      AND r.reporter_id IS NULL
      AND r.status = 'pending'
  ) >= 20 THEN
    RAISE EXCEPTION 'This post already has many reports waiting' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.post_reports_anon_limit_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS post_reports_anon_limit_guard ON public.post_reports;
CREATE TRIGGER post_reports_anon_limit_guard
  BEFORE INSERT ON public.post_reports
  FOR EACH ROW
  WHEN (NEW.reporter_id IS NULL)
  EXECUTE FUNCTION public.post_reports_anon_limit_guard();

-- 5.
NOTIFY pgrst, 'reload schema';