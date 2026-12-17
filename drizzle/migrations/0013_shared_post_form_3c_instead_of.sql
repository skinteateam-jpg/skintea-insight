ALTER TABLE public.product_post_items
  ADD COLUMN IF NOT EXISTS instead_of_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL;
ALTER TABLE public.product_post_items
  DROP CONSTRAINT IF EXISTS product_post_items_instead_of_check;
ALTER TABLE public.product_post_items
  ADD CONSTRAINT product_post_items_instead_of_check
    CHECK (instead_of_product_id IS NULL OR product_id IS DISTINCT FROM instead_of_product_id);