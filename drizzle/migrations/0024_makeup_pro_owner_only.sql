-- makeup_pro_owner_only: profiles.is_makeup_pro is readable only by its owner. Idempotent.

-- 1. No browser role may read the column. INSERT and UPDATE on the column stay as they are for authenticated;
--    the existing UPDATE policy limits writes to auth.uid() = user_id.
REVOKE SELECT (is_makeup_pro) ON public.profiles FROM PUBLIC;
REVOKE SELECT (is_makeup_pro) ON public.profiles FROM anon;
REVOKE SELECT (is_makeup_pro) ON public.profiles FROM authenticated;

-- 2. The owner reads their own value through this function only.
CREATE OR REPLACE FUNCTION public.my_makeup_pro()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_makeup_pro FROM public.profiles WHERE user_id = auth.uid()), false)
$$;

COMMENT ON FUNCTION public.my_makeup_pro() IS
  'The signed-in caller''s own profiles.is_makeup_pro (false when there is no profile). The column itself is not readable by anon or authenticated.';

REVOKE ALL ON FUNCTION public.my_makeup_pro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_makeup_pro() TO authenticated;

-- 3. Tell the API about the change.
NOTIFY pgrst, 'reload schema';