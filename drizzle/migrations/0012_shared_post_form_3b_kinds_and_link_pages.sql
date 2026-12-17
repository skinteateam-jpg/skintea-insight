-- A2 (guessing a look's products) and B3 (recreating a look) are kinds of own posts connected to a look page.
ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_kind_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_kind_check
  CHECK (kind IS NULL OR kind IN ('quote','A2','B1','B3','C1','C2','C3','C4','C5','C5T','D1','D2'));

-- Pages made from someone else's link are unique by link, not by name: two different videos may share a title
-- ("GRWM"). Pages made by name only stay unique by normalized name.
DROP INDEX IF EXISTS public.post_pages_kind_name_key_idx;
CREATE UNIQUE INDEX IF NOT EXISTS post_pages_kind_name_key_idx ON public.post_pages (kind, name_key) WHERE source_url IS NULL;