ALTER TABLE public.product_posts
  ADD COLUMN IF NOT EXISTS link_author text,
  ADD COLUMN IF NOT EXISTS link_title text,
  ADD COLUMN IF NOT EXISTS link_cover_path text,
  ADD COLUMN IF NOT EXISTS link_is_short boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS link_status text,
  ADD COLUMN IF NOT EXISTS link_checked_at timestamptz;

ALTER TABLE public.product_posts
  DROP CONSTRAINT IF EXISTS product_posts_link_status_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_cover_path_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_details_check;
ALTER TABLE public.product_posts
  ADD CONSTRAINT product_posts_link_status_check
    CHECK (link_status IS NULL OR link_status IN ('ok','removed','unknown')),
  ADD CONSTRAINT product_posts_link_cover_path_check
    CHECK (link_cover_path IS NULL OR link_cover_path = 'posts/' || id::text || '.jpg'),
  ADD CONSTRAINT product_posts_link_details_check
    CHECK (link_url IS NOT NULL OR (link_author IS NULL AND link_title IS NULL
      AND link_cover_path IS NULL AND link_status IS NULL AND NOT link_is_short));

CREATE INDEX IF NOT EXISTS product_posts_link_check_idx
  ON public.product_posts (link_checked_at NULLS FIRST) WHERE link_url IS NOT NULL;

-- Link details are written only by the server. A new post always starts without them.
CREATE OR REPLACE FUNCTION public.product_posts_reset_link_details() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.link_author := NULL;
  NEW.link_title := NULL;
  NEW.link_cover_path := NULL;
  NEW.link_is_short := false;
  NEW.link_checked_at := NULL;
  NEW.link_status := CASE WHEN NEW.link_url IS NULL THEN NULL ELSE 'unknown' END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_posts_reset_link_details ON public.product_posts;
CREATE TRIGGER product_posts_reset_link_details BEFORE INSERT ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_reset_link_details();