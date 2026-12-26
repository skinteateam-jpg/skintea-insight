CREATE TABLE IF NOT EXISTS public.post_view_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.product_posts(id) ON DELETE CASCADE,
  action text NOT NULL CONSTRAINT post_view_events_action_check
    CHECK (action IN ('open','view5s','fire','comment','save','product_tap','tried')),
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.post_view_events IS 'Tea feed taste: what a member opened, watched 5 seconds, fired, commented, saved, tapped a product on, or tried. Readable only by that member and admins. Admin accounts are not recorded.';

CREATE INDEX IF NOT EXISTS post_view_events_user_created_idx ON public.post_view_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS post_view_events_post_idx ON public.post_view_events (post_id);

REVOKE ALL ON public.post_view_events FROM PUBLIC, anon, authenticated;
GRANT INSERT (post_id, action) ON public.post_view_events TO authenticated;
GRANT SELECT ON public.post_view_events TO authenticated;

ALTER TABLE public.post_view_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members add their own post view events" ON public.post_view_events;
CREATE POLICY "Members add their own post view events"
  ON public.post_view_events FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND NOT (SELECT public.current_user_is_admin()));

DROP POLICY IF EXISTS "Members read their own post view events" ON public.post_view_events;
CREATE POLICY "Members read their own post view events"
  ON public.post_view_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.current_user_is_admin()));

CREATE OR REPLACE FUNCTION public.tea_feed(p_limit integer DEFAULT 1000)
RETURNS TABLE(post_id uuid, created_at timestamptz, hot double precision, affinity double precision)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  cand AS (
    SELECT p.id, p.created_at, p.user_id, p.page_id
    FROM public.product_posts p
    WHERE p.hidden_at IS NULL
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 1000), 1), 2000)
  ),
  f AS (SELECT x.post_id, count(*) AS n FROM public.product_post_fires x WHERE x.post_id IN (SELECT id FROM cand) GROUP BY x.post_id),
  c AS (SELECT x.post_id, count(*) AS n FROM public.product_post_comments x WHERE x.post_id IN (SELECT id FROM cand) GROUP BY x.post_id),
  enough AS (SELECT count(*) >= 10 AS ok FROM public.post_view_events e, me WHERE e.user_id = me.uid),
  ev AS (
    SELECT e.post_id, sum(CASE e.action WHEN 'open' THEN 1 WHEN 'view5s' THEN 2 WHEN 'fire' THEN 3 WHEN 'product_tap' THEN 3
      WHEN 'comment' THEN 4 WHEN 'save' THEN 4 WHEN 'tried' THEN 5 ELSE 0 END)::float8 AS w
    FROM public.post_view_events e
    JOIN me ON e.user_id = me.uid
    JOIN public.product_posts p ON p.id = e.post_id AND p.user_id <> me.uid
    WHERE e.created_at > now() - interval '90 days'
    GROUP BY e.post_id
  ),
  tot AS (SELECT COALESCE(sum(w), 0) AS t FROM ev),
  feat AS (
    SELECT 'u:' || p.user_id::text AS k, ev.w FROM ev JOIN public.product_posts p ON p.id = ev.post_id
    UNION ALL SELECT 'g:' || p.page_id::text, ev.w FROM ev JOIN public.product_posts p ON p.id = ev.post_id WHERE p.page_id IS NOT NULL
    UNION ALL SELECT 'p:' || i.product_id::text, ev.w FROM ev JOIN public.product_post_items i ON i.post_id = ev.post_id WHERE i.product_id IS NOT NULL
    UNION ALL SELECT 't:' || t.trend_id::text, ev.w FROM ev JOIN public.product_post_trends t ON t.post_id = ev.post_id
  ),
  fw AS (SELECT k, sum(w) AS w FROM feat GROUP BY k),
  cf AS (
    SELECT cand.id, 'u:' || cand.user_id::text AS k FROM cand
    UNION SELECT cand.id, 'g:' || cand.page_id::text FROM cand WHERE cand.page_id IS NOT NULL
    UNION SELECT i.post_id, 'p:' || i.product_id::text FROM public.product_post_items i WHERE i.post_id IN (SELECT id FROM cand) AND i.product_id IS NOT NULL
    UNION SELECT t.post_id, 't:' || t.trend_id::text FROM public.product_post_trends t WHERE t.post_id IN (SELECT id FROM cand)
  ),
  aff AS (SELECT cf.id, sum(fw.w) AS s FROM cf JOIN fw USING (k) GROUP BY cf.id)
  SELECT cand.id, cand.created_at,
    (COALESCE(f.n, 0) + 2 * COALESCE(c.n, 0) + 1)::float8
      / power(GREATEST(extract(epoch FROM (now() - cand.created_at)), 0) / 3600.0 + 2, 1.5),
    CASE WHEN (SELECT ok FROM enough) AND (SELECT t FROM tot) > 0
      THEN LEAST(COALESCE(aff.s, 0) / (SELECT t FROM tot), 2) ELSE 0 END
  FROM cand
  LEFT JOIN f ON f.post_id = cand.id
  LEFT JOIN c ON c.post_id = cand.id
  LEFT JOIN aff ON aff.id = cand.id;
$$;

REVOKE ALL ON FUNCTION public.tea_feed(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tea_feed(integer) TO anon, authenticated;
