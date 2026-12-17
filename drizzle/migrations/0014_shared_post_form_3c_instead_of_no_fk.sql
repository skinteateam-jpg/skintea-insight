ALTER TABLE public.product_post_items DROP CONSTRAINT IF EXISTS product_post_items_instead_of_product_id_fkey;
ALTER TABLE public.product_post_items ADD COLUMN IF NOT EXISTS instead_of_product_id uuid;
ALTER TABLE public.product_post_items DROP CONSTRAINT IF EXISTS product_post_items_instead_of_check;
ALTER TABLE public.product_post_items ADD CONSTRAINT product_post_items_instead_of_check
  CHECK (instead_of_product_id IS NULL OR product_id IS DISTINCT FROM instead_of_product_id);
CREATE OR REPLACE FUNCTION public.product_post_items_check_instead_of() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.instead_of_product_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = NEW.instead_of_product_id) THEN
    RAISE EXCEPTION 'instead_of_product_id must be a catalog product';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_post_items_check_instead_of ON public.product_post_items;
CREATE TRIGGER product_post_items_check_instead_of BEFORE INSERT OR UPDATE OF instead_of_product_id ON public.product_post_items
  FOR EACH ROW EXECUTE FUNCTION public.product_post_items_check_instead_of();
NOTIFY pgrst, 'reload schema';