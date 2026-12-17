ALTER TABLE public.product_post_comments
  ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verdict text;
ALTER TABLE public.product_post_comments
  DROP CONSTRAINT IF EXISTS product_post_comments_verdict_check,
  DROP CONSTRAINT IF EXISTS product_post_comments_verdict_needs_product_check;
ALTER TABLE public.product_post_comments
  ADD CONSTRAINT product_post_comments_verdict_check
    CHECK (verdict IS NULL OR verdict IN ('Repurchased','Would buy again','On the fence','Wouldn''t repurchase','Just got it')),
  ADD CONSTRAINT product_post_comments_verdict_needs_product_check
    CHECK (verdict IS NULL OR product_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS product_post_comments_product_id_idx ON public.product_post_comments (product_id) WHERE product_id IS NOT NULL;

-- A product (and its rating) may only be attached to a top-level answer on a question post (kind D1).
CREATE OR REPLACE FUNCTION public.product_post_comments_answer_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.product_id IS NOT NULL THEN
    IF NEW.parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Only an answer, not a reply, can carry a product';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.product_posts p WHERE p.id = NEW.post_id AND p.kind = 'D1') THEN
      RAISE EXCEPTION 'Only answers to a question can carry a product';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_post_comments_answer_guard ON public.product_post_comments;
CREATE TRIGGER product_post_comments_answer_guard BEFORE INSERT OR UPDATE OF product_id, parent_id ON public.product_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.product_post_comments_answer_guard();

-- Fires on answers: same rules as fires on posts (a member sees only their own rows; totals come from the function).
CREATE TABLE IF NOT EXISTS public.product_post_comment_fires (
  comment_id uuid NOT NULL REFERENCES public.product_post_comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS product_post_comment_fires_user_id_idx ON public.product_post_comment_fires (user_id);
ALTER TABLE public.product_post_comment_fires ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_post_comment_fires FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.product_post_comment_fires TO authenticated;
GRANT ALL ON public.product_post_comment_fires TO service_role;
DROP POLICY IF EXISTS "Members read their own answer fires" ON public.product_post_comment_fires;
CREATE POLICY "Members read their own answer fires" ON public.product_post_comment_fires
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Members add their own answer fire" ON public.product_post_comment_fires;
CREATE POLICY "Members add their own answer fire" ON public.product_post_comment_fires
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Members remove their own answer fire" ON public.product_post_comment_fires;
CREATE POLICY "Members remove their own answer fire" ON public.product_post_comment_fires
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- Totals per answer for anyone; never who fired.
CREATE OR REPLACE FUNCTION public.answer_fire_counts(p_comment_ids uuid[])
RETURNS TABLE(comment_id uuid, fire_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT c.id, (SELECT count(*)::int FROM public.product_post_comment_fires f WHERE f.comment_id = c.id)
    FROM unnest(p_comment_ids) AS c(id);
$$;
REVOKE EXECUTE ON FUNCTION public.answer_fire_counts(uuid[]) FROM public;
GRANT EXECUTE ON FUNCTION public.answer_fire_counts(uuid[]) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';