-- Look Tea redesign (2026-12-13): product slots on look items and hashtag usage counts. Idempotent.
ALTER TABLE public.product_post_items ADD COLUMN IF NOT EXISTS slot text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'product_post_items_slot_check'
      AND conrelid = 'public.product_post_items'::regclass
  ) THEN
    ALTER TABLE public.product_post_items
      ADD CONSTRAINT product_post_items_slot_check
      CHECK (slot IS NULL OR slot IN ('skin_prep','base','cheeks','eyes','brows','lips','setting','tools','other'));
  END IF;
END $$;

COMMENT ON COLUMN public.product_post_items.slot IS
  'Look Tea slot the poster put the product in: skin_prep, base, cheeks, eyes, brows, lips, setting, tools, other. NULL on items posted before slots existed.';

-- How many Product Talk posts used each hashtag (case-insensitive, leading # ignored). Totals only.
CREATE OR REPLACE FUNCTION public.product_post_hashtags(
  p_prefix text DEFAULT NULL,
  p_days integer DEFAULT NULL,
  p_limit integer DEFAULT 8
)
RETURNS TABLE(hashtag text, post_count integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT t.tag, count(DISTINCT t.post_id)::integer
  FROM (
    SELECT p.id AS post_id, lower(btrim(ltrim(btrim(h), '#'))) AS tag
    FROM public.product_posts p
    CROSS JOIN LATERAL unnest(p.hashtags) AS h
    WHERE p_days IS NULL OR p.created_at >= now() - make_interval(days => p_days)
  ) t
  WHERE t.tag <> ''
    AND (
      p_prefix IS NULL
      OR strpos(t.tag, lower(btrim(ltrim(btrim(p_prefix), '#')))) = 1
    )
  GROUP BY t.tag
  ORDER BY 2 DESC, 1
  LIMIT least(greatest(coalesce(p_limit, 8), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.product_post_hashtags(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.product_post_hashtags(text, integer, integer) TO anon, authenticated, service_role;