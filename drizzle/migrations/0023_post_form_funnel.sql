CREATE TABLE IF NOT EXISTS public.post_form_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL,
  step text NOT NULL CONSTRAINT post_form_events_step_check CHECK (step IN ('open','rate','posted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT post_form_events_session_step_key UNIQUE (session_id, step)
);

COMMENT ON TABLE public.post_form_events IS 'Post form funnel: one row per step reached in one opening of the form. No user, no content.';

CREATE INDEX IF NOT EXISTS post_form_events_created_at_idx ON public.post_form_events (created_at);

REVOKE ALL ON public.post_form_events FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.post_form_events TO authenticated;

ALTER TABLE public.post_form_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in members can add post form events" ON public.post_form_events;
CREATE POLICY "Signed-in members can add post form events"
  ON public.post_form_events
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.admin_post_form_funnel(p_days integer DEFAULT 30)
RETURNS TABLE(opened bigint, rated bigint, rated_posted bigint, posted bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 30), 1), 365);
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH s AS (
    SELECT e.session_id,
           bool_or(e.step = 'open')   AS has_open,
           bool_or(e.step = 'rate')   AS has_rate,
           bool_or(e.step = 'posted') AS has_posted
    FROM public.post_form_events e
    WHERE e.created_at >= now() - make_interval(days => v_days)
    GROUP BY e.session_id
  )
  SELECT
    count(*) FILTER (WHERE s.has_open),
    count(*) FILTER (WHERE s.has_rate),
    count(*) FILTER (WHERE s.has_rate AND s.has_posted),
    count(*) FILTER (WHERE s.has_posted)
  FROM s;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_post_form_funnel(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_post_form_funnel(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';