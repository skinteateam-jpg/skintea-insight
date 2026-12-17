CREATE TABLE IF NOT EXISTS public.post_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('look','tip')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  name_key text NOT NULL,
  source_url text CHECK (source_url IS NULL OR (source_url ~ '^https://' AND char_length(source_url) <= 2000)),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS post_pages_kind_name_key_idx ON public.post_pages (kind, name_key);
CREATE UNIQUE INDEX IF NOT EXISTS post_pages_kind_source_url_idx ON public.post_pages (kind, source_url) WHERE source_url IS NOT NULL;

-- name_key: lowercase, every run of characters that is not a letter or digit becomes one space, trimmed.
CREATE OR REPLACE FUNCTION public.post_pages_set_name_key() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.name := btrim(regexp_replace(NEW.name, '\s+', ' ', 'g'));
  NEW.name_key := btrim(regexp_replace(lower(NEW.name), '[^[:alnum:]]+', ' ', 'g'));
  IF NEW.name_key = '' THEN RAISE EXCEPTION 'A page name needs letters or digits'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS post_pages_set_name_key ON public.post_pages;
CREATE TRIGGER post_pages_set_name_key BEFORE INSERT OR UPDATE OF name ON public.post_pages
  FOR EACH ROW EXECUTE FUNCTION public.post_pages_set_name_key();

ALTER TABLE public.post_pages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can view post pages" ON public.post_pages;
CREATE POLICY "Anyone can view post pages" ON public.post_pages FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Signed-in members create post pages" ON public.post_pages;
CREATE POLICY "Signed-in members create post pages" ON public.post_pages FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());
DROP POLICY IF EXISTS "Admins can update post pages" ON public.post_pages;
CREATE POLICY "Admins can update post pages" ON public.post_pages FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true));
DROP POLICY IF EXISTS "Admins can delete post pages" ON public.post_pages;
CREATE POLICY "Admins can delete post pages" ON public.post_pages FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_admin = true));
GRANT SELECT ON public.post_pages TO anon, authenticated;
GRANT INSERT ON public.post_pages TO authenticated;

ALTER TABLE public.product_posts
  ADD COLUMN IF NOT EXISTS page_id uuid REFERENCES public.post_pages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tried_post_id uuid REFERENCES public.product_posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tried_result text;
CREATE INDEX IF NOT EXISTS product_posts_page_id_idx ON public.product_posts (page_id) WHERE page_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_posts_tried_post_id_idx ON public.product_posts (tried_post_id) WHERE tried_post_id IS NOT NULL;

ALTER TABLE public.product_posts
  DROP CONSTRAINT IF EXISTS product_posts_tried_result_check,
  DROP CONSTRAINT IF EXISTS product_posts_tried_needs_tip_check,
  DROP CONSTRAINT IF EXISTS product_posts_tried_not_self_check,
  DROP CONSTRAINT IF EXISTS product_posts_kind_check;
ALTER TABLE public.product_posts
  ADD CONSTRAINT product_posts_tried_result_check
    CHECK (tried_result IS NULL OR tried_result IN ('Worked','Kind of','Didn''t work for me')),
  ADD CONSTRAINT product_posts_tried_needs_tip_check
    CHECK (tried_result IS NULL OR tried_post_id IS NOT NULL OR page_id IS NOT NULL),
  ADD CONSTRAINT product_posts_tried_not_self_check
    CHECK (tried_post_id IS NULL OR tried_post_id <> id),
  ADD CONSTRAINT product_posts_kind_check
    CHECK (kind IS NULL OR kind IN ('quote','B1','C1','C2','C3','C4','C5','C5T','D1','D2'));

-- tried_post_id may only point at an own tip (kind C5); page_id with a tried_result must be a tip page.
CREATE OR REPLACE FUNCTION public.product_posts_check_connections() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.tried_post_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.product_posts t WHERE t.id = NEW.tried_post_id AND t.kind = 'C5'
  ) THEN
    RAISE EXCEPTION 'tried_post_id must point to a tip post';
  END IF;
  IF NEW.tried_result IS NOT NULL AND NEW.tried_post_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.post_pages g WHERE g.id = NEW.page_id AND g.kind = 'tip'
  ) THEN
    RAISE EXCEPTION 'A tried result needs a tip';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_posts_check_connections ON public.product_posts;
CREATE TRIGGER product_posts_check_connections BEFORE INSERT OR UPDATE OF tried_post_id, tried_result, page_id ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_check_connections();