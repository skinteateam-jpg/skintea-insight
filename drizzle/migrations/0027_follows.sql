-- follows (owner approval: Chi, 2026-12-21). Idempotent.

-- 1. Members follow members
CREATE TABLE IF NOT EXISTS public.user_follows (
  follower_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  followed_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id),
  CONSTRAINT user_follows_not_self CHECK (follower_id <> followed_id)
);
CREATE INDEX IF NOT EXISTS user_follows_followed_idx ON public.user_follows (followed_id, created_at DESC);
REVOKE ALL ON public.user_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_follows TO authenticated;
GRANT ALL ON public.user_follows TO service_role;
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Both sides read a follow" ON public.user_follows;
CREATE POLICY "Both sides read a follow" ON public.user_follows FOR SELECT TO authenticated
  USING (follower_id = (SELECT auth.uid()) OR followed_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Members follow as themselves" ON public.user_follows;
CREATE POLICY "Members follow as themselves" ON public.user_follows FOR INSERT TO authenticated
  WITH CHECK (follower_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Members unfollow as themselves" ON public.user_follows;
CREATE POLICY "Members unfollow as themselves" ON public.user_follows FOR DELETE TO authenticated
  USING (follower_id = (SELECT auth.uid()));

-- A block, in either direction, stops a follow; a new block removes the follows between the two.
CREATE OR REPLACE FUNCTION public.user_follows_block_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = NEW.followed_id AND b.blocked_id = NEW.follower_id)
       OR (b.blocker_id = NEW.follower_id AND b.blocked_id = NEW.followed_id)
  ) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.user_follows_block_gate() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS user_follows_block_gate ON public.user_follows;
CREATE TRIGGER user_follows_block_gate BEFORE INSERT ON public.user_follows
  FOR EACH ROW EXECUTE FUNCTION public.user_follows_block_gate();

CREATE OR REPLACE FUNCTION public.blocks_remove_follows()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  DELETE FROM public.user_follows f
   WHERE (f.follower_id = NEW.blocker_id AND f.followed_id = NEW.blocked_id)
      OR (f.follower_id = NEW.blocked_id AND f.followed_id = NEW.blocker_id);
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.blocks_remove_follows() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS blocks_remove_follows ON public.blocks;
CREATE TRIGGER blocks_remove_follows AFTER INSERT ON public.blocks
  FOR EACH ROW EXECUTE FUNCTION public.blocks_remove_follows();

-- Public totals only, never who.
CREATE OR REPLACE FUNCTION public.follow_counts(p_user uuid)
RETURNS TABLE (followers integer, following integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT (SELECT count(*)::integer FROM public.user_follows f WHERE f.followed_id = p_user),
         (SELECT count(*)::integer FROM public.user_follows f WHERE f.follower_id = p_user);
$fn$;
REVOKE ALL ON FUNCTION public.follow_counts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.follow_counts(uuid) TO anon, authenticated;

-- The caller's own lists. p_kind: 'followers' or 'following'.
CREATE OR REPLACE FUNCTION public.my_follow_list(p_kind text)
RETURNS TABLE (user_id uuid, username text, avatar_url text, i_follow boolean, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT x.other_id, p.username, p.avatar_url,
         EXISTS (SELECT 1 FROM public.user_follows m WHERE m.follower_id = auth.uid() AND m.followed_id = x.other_id),
         x.created_at
  FROM (
    SELECT f.follower_id AS other_id, f.created_at FROM public.user_follows f
     WHERE p_kind = 'followers' AND f.followed_id = auth.uid()
    UNION ALL
    SELECT f.followed_id, f.created_at FROM public.user_follows f
     WHERE p_kind = 'following' AND f.follower_id = auth.uid()
  ) x
  LEFT JOIN public.profiles p ON p.user_id = x.other_id
  ORDER BY x.created_at DESC, x.other_id
  LIMIT 500;
$fn$;
REVOKE ALL ON FUNCTION public.my_follow_list(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_follow_list(text) TO authenticated;

-- 2. Members follow clinics. Private: only the member reads their rows.
CREATE TABLE IF NOT EXISTS public.clinic_follows (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, clinic_id)
);
CREATE INDEX IF NOT EXISTS clinic_follows_clinic_idx ON public.clinic_follows (clinic_id);
REVOKE ALL ON public.clinic_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.clinic_follows TO authenticated;
GRANT ALL ON public.clinic_follows TO service_role;
ALTER TABLE public.clinic_follows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members read their own clinic follows" ON public.clinic_follows;
CREATE POLICY "Members read their own clinic follows" ON public.clinic_follows FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Members follow clinics as themselves" ON public.clinic_follows;
CREATE POLICY "Members follow clinics as themselves" ON public.clinic_follows FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.clinics c WHERE c.id = clinic_id AND c.listing_filter = 'passed'));
DROP POLICY IF EXISTS "Members unfollow clinics as themselves" ON public.clinic_follows;
CREATE POLICY "Members unfollow clinics as themselves" ON public.clinic_follows FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.clinic_follower_count(p_clinic uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT count(*)::integer FROM public.clinic_follows f WHERE f.clinic_id = p_clinic;
$fn$;
REVOKE ALL ON FUNCTION public.clinic_follower_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clinic_follower_count(uuid) TO anon, authenticated;

-- Follow replaces Save for clinics: keep what members had saved.
INSERT INTO public.clinic_follows (user_id, clinic_id, created_at)
SELECT s.user_id, s.clinic_id, coalesce(s.created_at, now())
FROM public.saved_clinics s
JOIN auth.users u ON u.id = s.user_id
JOIN public.clinics c ON c.id = s.clinic_id
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';