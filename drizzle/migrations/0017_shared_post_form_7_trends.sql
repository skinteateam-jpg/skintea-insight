-- Stage 7 trends (2026-12-18). Trends are pages Skintea creates; members only use hashtags.
-- A hashtag joins a trend when its key equals the trend's key or one of its aliases. The key is the tag in lowercase,
-- letters and digits only, with a trailing "makeup" / "look" / "looks" and a leading or trailing season or occasion
-- word removed. Being similar never joins: Chi decides candidates on the admin screen.

CREATE OR REPLACE FUNCTION public.trend_basic_key(p_tag text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT regexp_replace(regexp_replace(lower(coalesce(p_tag, '')), '[^[:alnum:]]+', '', 'g'), '(makeup|looks|look)$', '');
$$;

CREATE TABLE IF NOT EXISTS public.trend_season_words (
  word_key text PRIMARY KEY CHECK (word_key ~ '^[[:alnum:]]{2,}$'),
  word text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.trend_key(p_tag text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE
  k text := public.trend_basic_key(p_tag);
  w text;
BEGIN
  IF k = '' THEN RETURN ''; END IF;
  IF EXISTS (SELECT 1 FROM public.trend_season_words s WHERE s.word_key = k) THEN RETURN ''; END IF;
  FOR w IN SELECT s.word_key FROM public.trend_season_words s ORDER BY length(s.word_key) DESC LOOP
    IF length(k) > length(w) AND left(k, length(w)) = w THEN k := substr(k, length(w) + 1); END IF;
    IF length(k) > length(w) AND right(k, length(w)) = w THEN k := left(k, length(k) - length(w)); END IF;
  END LOOP;
  k := regexp_replace(k, '(makeup|looks|look)$', '');
  IF length(k) < 2 THEN RETURN ''; END IF;
  RETURN k;
END $$;

CREATE TABLE IF NOT EXISTS public.trends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 60),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_key text NOT NULL UNIQUE CHECK (name_key ~ '^[[:alnum:]]{2,}$'),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.trend_aliases (
  alias_key text PRIMARY KEY CHECK (alias_key ~ '^[[:alnum:]]{2,}$'),
  trend_id uuid NOT NULL REFERENCES public.trends(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trend_aliases_trend_id_idx ON public.trend_aliases (trend_id);

-- A key is either a trend's name or an alias, never both.
CREATE OR REPLACE FUNCTION public.trend_key_unique_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_TABLE_NAME = 'trends' AND EXISTS (SELECT 1 FROM public.trend_aliases a WHERE a.alias_key = NEW.name_key) THEN
    RAISE EXCEPTION 'This name is already an alias of another trend';
  END IF;
  IF TG_TABLE_NAME = 'trend_aliases' AND EXISTS (SELECT 1 FROM public.trends t WHERE t.name_key = NEW.alias_key) THEN
    RAISE EXCEPTION 'This alias is already the name of a trend';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trends_key_unique_guard ON public.trends;
CREATE TRIGGER trends_key_unique_guard BEFORE INSERT OR UPDATE OF name_key ON public.trends
  FOR EACH ROW EXECUTE FUNCTION public.trend_key_unique_guard();
DROP TRIGGER IF EXISTS trend_aliases_key_unique_guard ON public.trend_aliases;
CREATE TRIGGER trend_aliases_key_unique_guard BEFORE INSERT OR UPDATE OF alias_key ON public.trend_aliases
  FOR EACH ROW EXECUTE FUNCTION public.trend_key_unique_guard();

-- Chi's decision on a candidate tag, so a tag marked "Just a hashtag" is not offered again.
CREATE TABLE IF NOT EXISTS public.trend_tag_decisions (
  tag_key text PRIMARY KEY CHECK (tag_key ~ '^[[:alnum:]]{2,}$'),
  decision text NOT NULL CHECK (decision IN ('alias', 'trend', 'hashtag')),
  trend_id uuid REFERENCES public.trends(id) ON DELETE SET NULL,
  decided_by uuid,
  decided_at timestamptz NOT NULL DEFAULT now()
);

-- Which trends a post is in. Written only by the functions below, never by the app.
CREATE TABLE IF NOT EXISTS public.product_post_trends (
  post_id uuid NOT NULL REFERENCES public.product_posts(id) ON DELETE CASCADE,
  trend_id uuid NOT NULL REFERENCES public.trends(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, trend_id)
);
CREATE INDEX IF NOT EXISTS product_post_trends_trend_id_idx ON public.product_post_trends (trend_id);

CREATE OR REPLACE FUNCTION public.refresh_post_trends(p_post_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.product_post_trends WHERE post_id = p_post_id;
  INSERT INTO public.product_post_trends (post_id, trend_id)
  SELECT DISTINCT p.id, coalesce(t.id, a.trend_id)
  FROM public.product_posts p
  CROSS JOIN LATERAL unnest(coalesce(p.hashtags, '{}'::text[])) AS h
  CROSS JOIN LATERAL (SELECT public.trend_key(h) AS k) key
  LEFT JOIN public.trends t ON t.name_key = key.k
  LEFT JOIN public.trend_aliases a ON a.alias_key = key.k
  WHERE p.id = p_post_id AND key.k <> '' AND coalesce(t.id, a.trend_id) IS NOT NULL
  ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.refresh_post_trends(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.product_posts_trends_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.refresh_post_trends(NEW.id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS product_posts_trends_sync ON public.product_posts;
CREATE TRIGGER product_posts_trends_sync AFTER INSERT OR UPDATE OF hashtags ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_trends_sync();

-- When a trend, an alias or a season word changes, every post with hashtags is matched again (small tables today).
CREATE OR REPLACE FUNCTION public.trends_resync_all() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.product_posts WHERE cardinality(coalesce(hashtags, '{}'::text[])) > 0 LOOP
    PERFORM public.refresh_post_trends(r.id);
  END LOOP;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trends_resync ON public.trends;
CREATE TRIGGER trends_resync AFTER INSERT OR UPDATE OF name_key OR DELETE ON public.trends
  FOR EACH STATEMENT EXECUTE FUNCTION public.trends_resync_all();
DROP TRIGGER IF EXISTS trend_aliases_resync ON public.trend_aliases;
CREATE TRIGGER trend_aliases_resync AFTER INSERT OR UPDATE OR DELETE ON public.trend_aliases
  FOR EACH STATEMENT EXECUTE FUNCTION public.trends_resync_all();
DROP TRIGGER IF EXISTS trend_season_words_resync ON public.trend_season_words;
CREATE TRIGGER trend_season_words_resync AFTER INSERT OR UPDATE OR DELETE ON public.trend_season_words
  FOR EACH STATEMENT EXECUTE FUNCTION public.trends_resync_all();

-- Access: anyone reads trends, aliases, season words and post links; only admins write the first three and decisions.
ALTER TABLE public.trends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trend_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trend_season_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trend_tag_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_post_trends ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.trends, public.trend_aliases, public.trend_season_words, public.trend_tag_decisions, public.product_post_trends FROM anon, authenticated;
GRANT SELECT ON public.trends, public.trend_aliases, public.trend_season_words, public.product_post_trends TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.trends, public.trend_aliases, public.trend_season_words TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trend_tag_decisions TO authenticated;
GRANT ALL ON public.trends, public.trend_aliases, public.trend_season_words, public.trend_tag_decisions, public.product_post_trends TO service_role;

CREATE POLICY "Anyone reads trends" ON public.trends FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone reads trend aliases" ON public.trend_aliases FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone reads season words" ON public.trend_season_words FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone reads post trends" ON public.product_post_trends FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Admins write trends" ON public.trends FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true));
CREATE POLICY "Admins write trend aliases" ON public.trend_aliases FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true));
CREATE POLICY "Admins write season words" ON public.trend_season_words FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true));
CREATE POLICY "Admins manage tag decisions" ON public.trend_tag_decisions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true));

-- Trend totals for anyone: posts and the newest post time ("Past trend" after 90 days is decided by the app).
CREATE OR REPLACE FUNCTION public.trend_summaries()
RETURNS TABLE(id uuid, name text, slug text, created_at timestamptz, post_count integer, last_post_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT t.id, t.name, t.slug, t.created_at, count(pt.post_id)::int, max(p.created_at)
  FROM public.trends t
  LEFT JOIN public.product_post_trends pt ON pt.trend_id = t.id
  LEFT JOIN public.product_posts p ON p.id = pt.post_id
  GROUP BY t.id
  ORDER BY count(pt.post_id) DESC, t.name;
$$;
REVOKE ALL ON FUNCTION public.trend_summaries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trend_summaries() TO anon, authenticated, service_role;

-- Candidates for Chi: a new tag key used by 5+ different members in 30 days, not already a trend, alias, season word
-- or decided tag. Admin only.
CREATE OR REPLACE FUNCTION public.trend_candidates(p_min_users integer DEFAULT 5, p_days integer DEFAULT 30)
RETURNS TABLE(tag_key text, sample_tag text, user_count integer, post_count integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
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
  ) x
  WHERE x.k <> ''
    AND NOT EXISTS (SELECT 1 FROM public.trends t WHERE t.name_key = x.k)
    AND NOT EXISTS (SELECT 1 FROM public.trend_aliases a WHERE a.alias_key = x.k)
    AND NOT EXISTS (SELECT 1 FROM public.trend_tag_decisions d WHERE d.tag_key = x.k)
  GROUP BY x.k
  HAVING count(DISTINCT x.user_id) >= p_min_users
  ORDER BY 3 DESC, 1;
END $$;
REVOKE ALL ON FUNCTION public.trend_candidates(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trend_candidates(integer, integer) TO authenticated, service_role;

-- The starting season and occasion words Chi approved (2026-12-18). Editable on the admin screen.
INSERT INTO public.trend_season_words (word_key, word) VALUES
  ('fall','fall'), ('autumn','autumn'), ('winter','winter'), ('spring','spring'), ('summer','summer'),
  ('holiday','holiday'), ('christmas','christmas'), ('halloween','halloween'), ('valentines','valentines'),
  ('datenight','date night'), ('wedding','wedding'), ('prom','prom'), ('nye','nye')
ON CONFLICT (word_key) DO NOTHING;

NOTIFY pgrst, 'reload schema';