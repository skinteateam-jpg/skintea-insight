ALTER TABLE public.product_posts
  ADD COLUMN IF NOT EXISTS link_url text,
  ADD COLUMN IF NOT EXISTS link_platform text,
  ADD COLUMN IF NOT EXISTS link_owner text,
  ADD COLUMN IF NOT EXISTS is_tip boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS kind text;

ALTER TABLE public.product_posts
  DROP CONSTRAINT IF EXISTS product_posts_link_platform_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_owner_check,
  DROP CONSTRAINT IF EXISTS product_posts_kind_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_complete_check,
  DROP CONSTRAINT IF EXISTS product_posts_link_other_platform_check,
  DROP CONSTRAINT IF EXISTS product_posts_kind_quote_check,
  DROP CONSTRAINT IF EXISTS product_posts_tip_check;
ALTER TABLE public.product_posts
  ADD CONSTRAINT product_posts_link_platform_check
    CHECK (link_platform IS NULL OR link_platform IN ('instagram','tiktok','youtube','x','threads')),
  ADD CONSTRAINT product_posts_link_owner_check
    CHECK (link_owner IS NULL OR link_owner IN ('mine','other')),
  ADD CONSTRAINT product_posts_kind_check
    CHECK (kind IS NULL OR kind IN ('quote','B1','C1','C2','C5','D1','D2')),
  ADD CONSTRAINT product_posts_link_complete_check
    CHECK ((link_url IS NULL AND link_platform IS NULL AND link_owner IS NULL)
        OR (link_url ~ '^https://' AND char_length(link_url) <= 2000
            AND link_platform IS NOT NULL AND link_owner IS NOT NULL)),
  ADD CONSTRAINT product_posts_link_other_platform_check
    CHECK (NOT (link_owner = 'other' AND link_platform IN ('x','threads'))),
  ADD CONSTRAINT product_posts_kind_quote_check
    CHECK (kind IS NULL OR ((kind = 'quote') = (link_owner IS NOT DISTINCT FROM 'other'))),
  ADD CONSTRAINT product_posts_tip_check
    CHECK (NOT is_tip OR link_owner IS DISTINCT FROM 'other');

ALTER TABLE public.product_post_items ALTER COLUMN verdict DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_item_verdict_rule() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.verdict IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.product_posts p WHERE p.id = NEW.post_id AND p.link_owner = 'other'
  ) THEN
    RAISE EXCEPTION 'A product needs a rating unless the post shares someone else''s link';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_post_items_verdict_rule ON public.product_post_items;
CREATE TRIGGER product_post_items_verdict_rule
  BEFORE INSERT OR UPDATE OF verdict, post_id ON public.product_post_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_item_verdict_rule();

UPDATE public.product_posts p SET kind = CASE
  WHEN EXISTS (SELECT 1 FROM public.product_post_items i LEFT JOIN public.products pr ON pr.id = i.product_id
               WHERE i.post_id = p.id AND (pr.category IN ('Lip','Base Makeup','Cheek & Contour','Eye Makeup','Nails')
                 OR (pr.id IS NULL AND i.slot IN ('base','cheeks','eyes','brows','lips','setting')))) THEN 'B1'
  WHEN (SELECT count(*) FROM public.product_post_items i WHERE i.post_id = p.id) = 1 THEN 'C1'
  WHEN (SELECT count(*) FROM public.product_post_items i WHERE i.post_id = p.id) >= 2 THEN 'C2'
  WHEN btrim(coalesce(p.title,'')) ~ '[?？]$' OR btrim(p.body) ~ '[?？]$' THEN 'D1'
  ELSE 'D2' END
WHERE p.kind IS NULL AND p.post_type = 'look-tea' AND p.link_owner IS NULL;