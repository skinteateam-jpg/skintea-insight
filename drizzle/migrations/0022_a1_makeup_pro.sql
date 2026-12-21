-- a1_makeup_pro: makeup professionals can post client work (kind A1). Idempotent.

-- 1. profiles.is_makeup_pro
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_makeup_pro boolean NOT NULL DEFAULT false;

-- profiles uses column-level grants only; a new column starts with none.
GRANT SELECT (is_makeup_pro), INSERT (is_makeup_pro), UPDATE (is_makeup_pro)
  ON public.profiles TO authenticated;
REVOKE ALL (is_makeup_pro) ON public.profiles FROM anon;

-- 2. product_posts.kind: same list plus 'A1', NULL still allowed
ALTER TABLE public.product_posts
  DROP CONSTRAINT IF EXISTS product_posts_kind_check;
ALTER TABLE public.product_posts
  ADD CONSTRAINT product_posts_kind_check CHECK (
    kind IS NULL OR kind = ANY (ARRAY['quote','A1','A2','B1','B3','C1','C2','C3','C4','C5','C5T','D1','D2']::text[])
  );

-- 3. Guard: only a makeup professional's post may be kind A1
CREATE OR REPLACE FUNCTION public.product_posts_a1_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.kind IS DISTINCT FROM 'A1' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.kind IS NOT DISTINCT FROM OLD.kind THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles pr
    WHERE pr.user_id = NEW.user_id AND pr.is_makeup_pro = true
  ) THEN
    RAISE EXCEPTION 'Only makeup professionals can post client work'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.product_posts_a1_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS product_posts_a1_guard ON public.product_posts;
CREATE TRIGGER product_posts_a1_guard
  BEFORE INSERT OR UPDATE OF kind ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.product_posts_a1_guard();

-- 5. Reload the API schema cache
NOTIFY pgrst, 'reload schema';