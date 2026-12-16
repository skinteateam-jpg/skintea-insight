ALTER TABLE public.product_post_items
  ADD COLUMN IF NOT EXISTS routine_order smallint,
  ADD COLUMN IF NOT EXISTS routine_am boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS routine_pm boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS similar_to_position smallint;

ALTER TABLE public.product_post_items
  DROP CONSTRAINT IF EXISTS product_post_items_routine_order_check,
  DROP CONSTRAINT IF EXISTS product_post_items_similar_to_check;
ALTER TABLE public.product_post_items
  ADD CONSTRAINT product_post_items_routine_order_check
    CHECK (routine_order IS NULL OR routine_order >= 1),
  ADD CONSTRAINT product_post_items_similar_to_check
    CHECK (similar_to_position IS NULL OR (similar_to_position >= 1 AND similar_to_position <> position));

ALTER TABLE public.product_posts DROP CONSTRAINT IF EXISTS product_posts_kind_check;
ALTER TABLE public.product_posts ADD CONSTRAINT product_posts_kind_check
  CHECK (kind IS NULL OR kind IN ('quote','B1','C1','C2','C3','C4','C5','D1','D2'));