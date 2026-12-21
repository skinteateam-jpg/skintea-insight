DROP FUNCTION IF EXISTS public.attach_page_source(uuid, uuid);

CREATE OR REPLACE FUNCTION public.attach_page_source(
  p_page_id uuid,
  p_post_id uuid,
  p_person_id uuid DEFAULT NULL,
  p_occasion text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_rows integer;
BEGIN
  IF v_uid IS NULL OR p_page_id IS NULL OR p_post_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.post_pages pg
  SET source_url = p.link_url,
      person_id = CASE
        WHEN pg.person_id IS NULL
          AND EXISTS (SELECT 1 FROM public.people pe WHERE pe.id = p_person_id)
        THEN p_person_id
        ELSE pg.person_id
      END,
      occasion = CASE
        WHEN pg.person_id IS NULL
          AND EXISTS (SELECT 1 FROM public.people pe WHERE pe.id = p_person_id)
          AND pg.occasion IS NULL
          AND length(btrim(coalesce(p_occasion, ''))) BETWEEN 1 AND 80
        THEN btrim(p_occasion)
        ELSE pg.occasion
      END
  FROM public.product_posts p
  WHERE pg.id = p_page_id
    AND pg.kind = 'look'
    AND pg.source_url IS NULL
    AND p.id = p_post_id
    AND p.user_id = v_uid
    AND p.page_id = pg.id
    AND p.link_owner = 'other'
    AND p.link_url IS NOT NULL
    AND p.hidden_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.post_pages o
      WHERE o.kind = 'look' AND o.source_url = p.link_url AND o.id <> pg.id
    );

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
EXCEPTION
  -- Another page took the same link at the same moment, or the link is not one a page accepts.
  WHEN unique_violation OR check_violation THEN
    RETURN false;
END $function$;

REVOKE ALL ON FUNCTION public.attach_page_source(uuid, uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.attach_page_source(uuid, uuid, uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';