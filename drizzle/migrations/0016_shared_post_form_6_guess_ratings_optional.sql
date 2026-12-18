-- A guess (kind A2) may leave a product unrated: the poster may not have used it. Every other own post still needs a rating.
CREATE OR REPLACE FUNCTION public.enforce_item_verdict_rule() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.verdict IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.product_posts p
    WHERE p.id = NEW.post_id AND (p.link_owner = 'other' OR p.kind = 'A2')
  ) THEN
    RAISE EXCEPTION 'A product needs a rating unless the post shares someone else''s link or is a guess';
  END IF;
  RETURN NEW;
END $$;