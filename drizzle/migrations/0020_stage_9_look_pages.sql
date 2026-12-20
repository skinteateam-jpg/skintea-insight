-- 1. People: who a look page is about.
CREATE TABLE IF NOT EXISTS public.people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CONSTRAINT people_name_check CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  slug text NOT NULL CONSTRAINT people_slug_key UNIQUE CONSTRAINT people_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_key text NOT NULL CONSTRAINT people_name_key_key UNIQUE,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.people_set_name_key() RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.name_key := lower(regexp_replace(NEW.name, '[^[:alnum:]]+', '', 'g'));
  IF length(NEW.name_key) < 2 THEN
    RAISE EXCEPTION 'A person''s name needs at least 2 letters or digits';
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.people_set_name_key() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS people_set_name_key ON public.people;
CREATE TRIGGER people_set_name_key
  BEFORE INSERT OR UPDATE OF name ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.people_set_name_key();

REVOKE ALL ON public.people FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.people TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.people TO authenticated;
GRANT ALL ON public.people TO service_role;

ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view people" ON public.people;
CREATE POLICY "Anyone can view people" ON public.people
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Signed-in members add people" ON public.people;
CREATE POLICY "Signed-in members add people" ON public.people
  FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));

DROP POLICY IF EXISTS "Admins can update people" ON public.people;
CREATE POLICY "Admins can update people" ON public.people
  FOR UPDATE TO authenticated
  USING ((select public.current_user_is_admin()))
  WITH CHECK ((select public.current_user_is_admin()));

DROP POLICY IF EXISTS "Admins can delete people" ON public.people;
CREATE POLICY "Admins can delete people" ON public.people
  FOR DELETE TO authenticated USING ((select public.current_user_is_admin()));

-- 2. Look pages: person and occasion. Existing post_pages policies are untouched.
ALTER TABLE public.post_pages
  ADD COLUMN IF NOT EXISTS person_id uuid NULL
    CONSTRAINT post_pages_person_id_fkey REFERENCES public.people(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS occasion text NULL
    CONSTRAINT post_pages_occasion_check CHECK (occasion IS NULL OR length(btrim(occasion)) BETWEEN 1 AND 80);
CREATE INDEX IF NOT EXISTS post_pages_person_id_idx ON public.post_pages (person_id);

-- 3. Posts: team credits.
ALTER TABLE public.product_posts
  ADD COLUMN IF NOT EXISTS credits jsonb NULL
    CONSTRAINT product_posts_credits_check CHECK (
      credits IS NULL OR (
        jsonb_typeof(credits) = 'object'
        AND (credits - 'makeup' - 'hair' - 'styling') = '{}'::jsonb
        AND length(credits::text) <= 400
      )
    );

-- 4. Saved looks: a member's saved look pages.
CREATE TABLE IF NOT EXISTS public.saved_looks (
  user_id uuid NOT NULL,
  page_id uuid NOT NULL CONSTRAINT saved_looks_page_id_fkey REFERENCES public.post_pages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT saved_looks_pkey PRIMARY KEY (user_id, page_id)
);
CREATE INDEX IF NOT EXISTS saved_looks_page_id_idx ON public.saved_looks (page_id);

REVOKE ALL ON public.saved_looks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.saved_looks TO authenticated;
GRANT ALL ON public.saved_looks TO service_role;

ALTER TABLE public.saved_looks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read own saved looks" ON public.saved_looks;
CREATE POLICY "Members read own saved looks" ON public.saved_looks
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Members save looks for themselves" ON public.saved_looks;
CREATE POLICY "Members save looks for themselves" ON public.saved_looks
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Members remove own saved looks" ON public.saved_looks;
CREATE POLICY "Members remove own saved looks" ON public.saved_looks
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

-- 5. Give a name-only look page its original link, from the caller's own post on that page.
CREATE OR REPLACE FUNCTION public.attach_page_source(p_page_id uuid, p_post_id uuid) RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_rows integer;
BEGIN
  IF v_uid IS NULL OR p_page_id IS NULL OR p_post_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.post_pages pg
  SET source_url = p.link_url
  FROM public.product_posts p
  WHERE pg.id = p_page_id
    AND pg.kind = 'look'
    AND pg.source_url IS NULL
    AND p.id = p_post_id
    AND p.user_id = v_uid
    AND p.page_id = pg.id
    AND p.link_owner = 'other'
    AND p.link_url IS NOT NULL
    AND p.hidden_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.post_pages o
      WHERE o.kind = 'look' AND o.source_url = p.link_url AND o.id <> pg.id
    );

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
EXCEPTION
  -- Another page took the same link at the same moment, or the link is not one a page accepts.
  WHEN unique_violation OR check_violation THEN
    RETURN false;
END $function$;
REVOKE ALL ON FUNCTION public.attach_page_source(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.attach_page_source(uuid, uuid) TO authenticated;

-- 6.
NOTIFY pgrst, 'reload schema';