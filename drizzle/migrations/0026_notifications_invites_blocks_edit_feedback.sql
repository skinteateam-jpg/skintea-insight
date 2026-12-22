-- notifications_invites_blocks_edit_feedback (owner approval: Chi, 2026-12-21). Idempotent.

-- =====================================================================================================
-- 3. Blocks (created first: the notification and comment triggers read it)
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS public.blocks (
  blocker_id uuid NOT NULL,
  blocked_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT blocks_not_self CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS blocks_blocked_id_idx ON public.blocks (blocked_id);
REVOKE ALL ON public.blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.blocks TO authenticated;
GRANT ALL ON public.blocks TO service_role;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Blockers read their own blocks" ON public.blocks;
CREATE POLICY "Blockers read their own blocks" ON public.blocks FOR SELECT TO authenticated
  USING (blocker_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Blockers add their own blocks" ON public.blocks;
CREATE POLICY "Blockers add their own blocks" ON public.blocks FOR INSERT TO authenticated
  WITH CHECK (blocker_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Blockers remove their own blocks" ON public.blocks;
CREATE POLICY "Blockers remove their own blocks" ON public.blocks FOR DELETE TO authenticated
  USING (blocker_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.product_post_comments_block_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_author uuid;
  v_top uuid;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.product_posts p
    JOIN public.blocks b ON b.blocker_id = p.user_id AND b.blocked_id = NEW.user_id
    WHERE p.id = NEW.post_id
  ) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT c.user_id, c.parent_id INTO v_author, v_top FROM public.product_post_comments c WHERE c.id = NEW.parent_id;
    IF v_author IS NOT NULL AND EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = v_author AND b.blocked_id = NEW.user_id) THEN
      RAISE EXCEPTION 'blocked' USING ERRCODE = 'P0001';
    END IF;
    -- A reply to a reply is stored under the top-level comment (product_post_comments_guard): check its author too.
    IF v_top IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.product_post_comments c2
      JOIN public.blocks b ON b.blocker_id = c2.user_id AND b.blocked_id = NEW.user_id
      WHERE c2.id = v_top
    ) THEN
      RAISE EXCEPTION 'blocked' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.product_post_comments_block_gate() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS product_post_comments_block_gate ON public.product_post_comments;
CREATE TRIGGER product_post_comments_block_gate BEFORE INSERT ON public.product_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.product_post_comments_block_gate();

CREATE OR REPLACE FUNCTION public.my_blocks()
RETURNS TABLE (user_id uuid, username text, avatar_url text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT b.blocked_id, p.username, p.avatar_url, b.created_at
  FROM public.blocks b
  LEFT JOIN public.profiles p ON p.user_id = b.blocked_id
  WHERE b.blocker_id = auth.uid()
  ORDER BY b.created_at DESC, b.blocked_id;
$fn$;
REVOKE ALL ON FUNCTION public.my_blocks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_blocks() TO authenticated;

-- =====================================================================================================
-- 1. Notifications
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  actor_id uuid NULL,
  kind text NOT NULL CONSTRAINT notifications_kind_check CHECK (kind IN ('answer','comment','reply','helpful','tried','hidden')),
  post_id uuid NULL REFERENCES public.product_posts(id) ON DELETE CASCADE,
  comment_id uuid NULL REFERENCES public.product_post_comments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz NULL
);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_post_id_idx ON public.notifications (post_id);
CREATE INDEX IF NOT EXISTS notifications_comment_id_idx ON public.notifications (comment_id);
CREATE INDEX IF NOT EXISTS notifications_actor_id_idx ON public.notifications (actor_id) WHERE actor_id IS NOT NULL;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Recipients read their own notifications" ON public.notifications;
CREATE POLICY "Recipients read their own notifications" ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Recipients mark their own notifications read" ON public.notifications;
CREATE POLICY "Recipients mark their own notifications read" ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- The only writer of notifications. Never to yourself, never when the recipient blocked the actor. A failure here
-- never blocks the comment, fire or post that caused it.
CREATE OR REPLACE FUNCTION public.notify_user(p_user uuid, p_actor uuid, p_kind text, p_post uuid, p_comment uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;
  IF p_actor IS NOT NULL AND (
       p_actor = p_user
       OR EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = p_user AND b.blocked_id = p_actor)
     ) THEN
    RETURN;
  END IF;
  IF p_kind = 'helpful' THEN
    -- Who found an answer helpful is private (fire rows are readable only by their owner), so the actor is not
    -- stored; one unread "helpful" per comment is enough, the total comes from answer_fire_counts.
    IF EXISTS (SELECT 1 FROM public.notifications n
               WHERE n.user_id = p_user AND n.kind = 'helpful' AND n.comment_id = p_comment AND n.read_at IS NULL) THEN
      RETURN;
    END IF;
    INSERT INTO public.notifications (user_id, actor_id, kind, post_id, comment_id) VALUES (p_user, NULL, p_kind, p_post, p_comment);
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, actor_id, kind, post_id, comment_id) VALUES (p_user, p_actor, p_kind, p_post, p_comment);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_user failed: %', SQLERRM;
END $fn$;
REVOKE ALL ON FUNCTION public.notify_user(uuid, uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_on_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_author uuid;
  v_kind text;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT c.user_id INTO v_author FROM public.product_post_comments c WHERE c.id = NEW.parent_id;
    PERFORM public.notify_user(v_author, NEW.user_id, 'reply', NEW.post_id, NEW.id);
  ELSE
    SELECT p.user_id, p.kind INTO v_author, v_kind FROM public.product_posts p WHERE p.id = NEW.post_id;
    PERFORM public.notify_user(v_author, NEW.user_id, CASE WHEN v_kind = 'D1' THEN 'answer' ELSE 'comment' END, NEW.post_id, NEW.id);
  END IF;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.notify_on_comment() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS product_post_comments_notify ON public.product_post_comments;
CREATE TRIGGER product_post_comments_notify AFTER INSERT ON public.product_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_comment();

CREATE OR REPLACE FUNCTION public.notify_on_comment_fire()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_author uuid;
  v_post uuid;
BEGIN
  SELECT c.user_id, c.post_id INTO v_author, v_post FROM public.product_post_comments c WHERE c.id = NEW.comment_id;
  PERFORM public.notify_user(v_author, NEW.user_id, 'helpful', v_post, NEW.comment_id);
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.notify_on_comment_fire() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS product_post_comment_fires_notify ON public.product_post_comment_fires;
CREATE TRIGGER product_post_comment_fires_notify AFTER INSERT ON public.product_post_comment_fires
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_comment_fire();

CREATE OR REPLACE FUNCTION public.notify_on_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_author uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.tried_post_id IS NOT NULL THEN
      SELECT p.user_id INTO v_author FROM public.product_posts p WHERE p.id = NEW.tried_post_id;
      PERFORM public.notify_user(v_author, NEW.user_id, 'tried', NEW.id, NULL);
    END IF;
  ELSIF OLD.hidden_at IS NULL AND NEW.hidden_at IS NOT NULL THEN
    PERFORM public.notify_user(NEW.user_id, NULL, 'hidden', NEW.id, NULL);
  END IF;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.notify_on_post() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS product_posts_notify_tried ON public.product_posts;
CREATE TRIGGER product_posts_notify_tried AFTER INSERT ON public.product_posts
  FOR EACH ROW WHEN (NEW.tried_post_id IS NOT NULL) EXECUTE FUNCTION public.notify_on_post();
DROP TRIGGER IF EXISTS product_posts_notify_hidden ON public.product_posts;
CREATE TRIGGER product_posts_notify_hidden AFTER UPDATE OF hidden_at ON public.product_posts
  FOR EACH ROW WHEN (OLD.hidden_at IS NULL AND NEW.hidden_at IS NOT NULL) EXECUTE FUNCTION public.notify_on_post();

CREATE OR REPLACE FUNCTION public.mark_notifications_read()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.notifications SET read_at = now() WHERE user_id = auth.uid() AND read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $fn$;
REVOKE ALL ON FUNCTION public.mark_notifications_read() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read() TO authenticated;

CREATE OR REPLACE FUNCTION public.unread_notification_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT count(*)::integer FROM public.notifications n WHERE n.user_id = auth.uid() AND n.read_at IS NULL;
$fn$;
REVOKE ALL ON FUNCTION public.unread_notification_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unread_notification_count() TO authenticated;

-- =====================================================================================================
-- 2. Invites
-- =====================================================================================================
-- The table and its backfill go together, so running this file again never turns later sign-ups into members.
DO $do$
BEGIN
  IF to_regclass('public.founding_members') IS NULL THEN
    CREATE TABLE public.founding_members (
      user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      invited_by uuid NULL,
      joined_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO public.founding_members (user_id, invited_by)
    SELECT u.id, NULL FROM auth.users u ON CONFLICT (user_id) DO NOTHING;
  END IF;
END $do$;
CREATE INDEX IF NOT EXISTS founding_members_invited_by_idx ON public.founding_members (invited_by, joined_at DESC);
REVOKE ALL ON public.founding_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.founding_members TO authenticated;
GRANT ALL ON public.founding_members TO service_role;
ALTER TABLE public.founding_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members read their own membership" ON public.founding_members;
CREATE POLICY "Members read their own membership" ON public.founding_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.invite_codes (
  code text PRIMARY KEY,
  created_by uuid NULL,
  used_by uuid NULL,
  used_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invite_codes_created_by_idx ON public.invite_codes (created_by);
CREATE INDEX IF NOT EXISTS invite_codes_used_by_idx ON public.invite_codes (used_by) WHERE used_by IS NOT NULL;
REVOKE ALL ON public.invite_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.invite_codes TO authenticated;
GRANT ALL ON public.invite_codes TO service_role;
ALTER TABLE public.invite_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Creators read their own invite codes" ON public.invite_codes;
CREATE POLICY "Creators read their own invite codes" ON public.invite_codes FOR SELECT TO authenticated
  USING (created_by = (SELECT auth.uid()));

-- Internal: makes and stores one new code. 8 characters from 32 unambiguous ones (no 0, O, 1, I, l).
CREATE OR REPLACE FUNCTION public.new_invite_code(p_created_by uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  c_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  v_i integer;
BEGIN
  LOOP
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    -- Only the fully random bytes of a v4 uuid (6 and 8 carry fixed bits).
    FOREACH v_i IN ARRAY ARRAY[0, 1, 2, 3, 4, 5, 10, 11] LOOP
      v_code := v_code || substr(c_alphabet, (get_byte(v_bytes, v_i) % 32) + 1, 1);
    END LOOP;
    BEGIN
      INSERT INTO public.invite_codes (code, created_by) VALUES (v_code, p_created_by);
      RETURN v_code;
    EXCEPTION WHEN unique_violation THEN
      NULL; -- try another
    END;
  END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION public.new_invite_code(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.am_i_member()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.founding_members f WHERE f.user_id = auth.uid())
    OR public.current_user_is_admin()
  );
$fn$;
REVOKE ALL ON FUNCTION public.am_i_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.am_i_member() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_invites()
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_unused integer;
BEGIN
  IF v_uid IS NULL OR NOT public.am_i_member() THEN
    RETURN json_build_object('unused', '[]'::json, 'joined', '[]'::json);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('invite:' || v_uid::text, 0));
  SELECT count(*) INTO v_unused FROM public.invite_codes c WHERE c.created_by = v_uid AND c.used_at IS NULL;
  WHILE v_unused < 3 LOOP
    PERFORM public.new_invite_code(v_uid);
    v_unused := v_unused + 1;
  END LOOP;
  RETURN json_build_object(
    'unused', coalesce((SELECT json_agg(c.code ORDER BY c.created_at, c.code)
                        FROM public.invite_codes c WHERE c.created_by = v_uid AND c.used_at IS NULL), '[]'::json),
    'joined', coalesce((SELECT json_agg(json_build_object('username', p.username, 'joined_at', f.joined_at) ORDER BY f.joined_at DESC)
                        FROM public.founding_members f
                        LEFT JOIN public.profiles p ON p.user_id = f.user_id
                        WHERE f.invited_by = v_uid), '[]'::json)
  );
END $fn$;
REVOKE ALL ON FUNCTION public.my_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_invites() TO authenticated;

CREATE OR REPLACE FUNCTION public.redeem_invite(p_code text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_by uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to use an invite' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('invite:' || v_uid::text, 0));
  IF public.am_i_member() THEN
    RETURN 'already';
  END IF;
  SELECT c.created_by INTO v_by FROM public.invite_codes c WHERE c.code = v_code AND c.used_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'invalid';
  END IF;
  UPDATE public.invite_codes SET used_by = v_uid, used_at = now() WHERE code = v_code;
  INSERT INTO public.founding_members (user_id, invited_by) VALUES (v_uid, v_by) ON CONFLICT (user_id) DO NOTHING;
  RETURN 'joined';
END $fn$;
REVOKE ALL ON FUNCTION public.redeem_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_invite(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_invites(p_count integer)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_codes text[] := '{}';
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'Only an admin can create invites' USING ERRCODE = '42501';
  END IF;
  IF p_count IS NULL OR p_count < 1 OR p_count > 50 THEN
    RAISE EXCEPTION 'Ask for 1 to 50 invites' USING ERRCODE = '22023';
  END IF;
  FOR i IN 1..p_count LOOP
    v_codes := v_codes || public.new_invite_code(NULL);
  END LOOP;
  RETURN v_codes;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_create_invites(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_invites(integer) TO authenticated;

-- Gate: posting needs a member or an admin.
CREATE OR REPLACE FUNCTION public.enforce_invite_only()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.founding_members f WHERE f.user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;
  IF public.current_user_is_admin() THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'invite_only' USING ERRCODE = 'P0001';
END $fn$;
REVOKE ALL ON FUNCTION public.enforce_invite_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS product_posts_invite_gate ON public.product_posts;
CREATE TRIGGER product_posts_invite_gate BEFORE INSERT ON public.product_posts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_invite_only();
DROP TRIGGER IF EXISTS posts_invite_gate ON public.posts;
CREATE TRIGGER posts_invite_gate BEFORE INSERT ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_invite_only();
DROP TRIGGER IF EXISTS surgery_posts_invite_gate ON public.surgery_posts;
CREATE TRIGGER surgery_posts_invite_gate BEFORE INSERT ON public.surgery_posts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_invite_only();
DROP TRIGGER IF EXISTS product_post_comments_invite_gate ON public.product_post_comments;
CREATE TRIGGER product_post_comments_invite_gate BEFORE INSERT ON public.product_post_comments
  FOR EACH ROW WHEN (NEW.product_id IS NOT NULL) EXECUTE FUNCTION public.enforce_invite_only();

-- =====================================================================================================
-- 4. Editing your own Tea post
-- =====================================================================================================
ALTER TABLE public.product_posts ADD COLUMN IF NOT EXISTS edited_at timestamptz NULL;
GRANT SELECT (edited_at) ON public.product_posts TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.edit_my_post(p_post uuid, p_title text, p_body text, p_hashtags text[], p_verdicts jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  c_verdicts constant text[] := ARRAY['Repurchased', 'Would buy again', 'On the fence', 'Wouldn''t repurchase', 'Just got it'];
  v_uid uuid := auth.uid();
  v_post public.product_posts%ROWTYPE;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_tags text[];
  v_el jsonb;
  v_pos integer;
  v_new text;
  v_item public.product_post_items%ROWTYPE;
  v_old_status text;
  v_new_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to edit your post' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_post FROM public.product_posts WHERE id = p_post FOR UPDATE;
  IF NOT FOUND OR v_post.user_id <> v_uid THEN
    RAISE EXCEPTION 'You can only edit your own post' USING ERRCODE = '42501';
  END IF;

  -- Same rules as the post form: a title is required (80 characters at most), the text may be empty (2200 at most).
  IF v_title = '' THEN
    RAISE EXCEPTION 'Add a title' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_title) > 80 THEN
    RAISE EXCEPTION 'The title can be 80 characters at most' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) > 2200 THEN
    RAISE EXCEPTION 'The text can be 2200 characters at most' USING ERRCODE = '22023';
  END IF;

  -- Same cleaning as normalizeHashtag / withHashtag in src/lib/lookSlots.ts: "#tag", no spaces, commas or inner #,
  -- 40 characters at most, the first spelling wins when two differ only by letter case. NULL keeps the hashtags.
  IF p_hashtags IS NULL THEN
    v_tags := v_post.hashtags;
  ELSE
    SELECT coalesce(array_agg(d.tag ORDER BY d.ord), '{}'::text[]) INTO v_tags
    FROM (
      SELECT DISTINCT ON (lower(s.tag)) s.tag, s.ord
      FROM (
        SELECT '#' || left(regexp_replace(btrim(u.h), '[\s,#]+', '', 'g'), 40) AS tag, u.ord
        FROM unnest(p_hashtags) WITH ORDINALITY AS u(h, ord)
        WHERE u.h IS NOT NULL
      ) s
      WHERE s.tag <> '#'
      ORDER BY lower(s.tag), s.ord
    ) d;
  END IF;

  IF p_verdicts IS NOT NULL THEN
    IF jsonb_typeof(p_verdicts) <> 'array' THEN
      RAISE EXCEPTION 'Ratings must be a list' USING ERRCODE = '22023';
    END IF;
    FOR v_el IN SELECT e FROM jsonb_array_elements(p_verdicts) AS e LOOP
      IF jsonb_typeof(v_el) <> 'object' OR jsonb_typeof(v_el -> 'position') IS DISTINCT FROM 'number'
         OR (v_el ->> 'position') !~ '^[0-9]{1,5}$' THEN
        RAISE EXCEPTION 'Each rating needs a product position' USING ERRCODE = '22023';
      END IF;
      v_pos := (v_el ->> 'position')::integer;
      v_new := v_el ->> 'verdict';
      IF v_new IS NOT NULL AND NOT (v_new = ANY (c_verdicts)) THEN
        RAISE EXCEPTION 'Unknown rating: %', v_new USING ERRCODE = '22023';
      END IF;
      -- Same rule as enforce_item_verdict_rule.
      IF v_new IS NULL AND NOT (v_post.link_owner IS NOT DISTINCT FROM 'other' OR v_post.kind IS NOT DISTINCT FROM 'A2') THEN
        RAISE EXCEPTION 'A product needs a rating unless the post shares someone else''s link or is a guess' USING ERRCODE = '22023';
      END IF;
      SELECT * INTO v_item FROM public.product_post_items i WHERE i.post_id = p_post AND i.position = v_pos;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'This post has no product at position %', v_pos USING ERRCODE = '22023';
      END IF;
      IF v_item.verdict IS DISTINCT FROM v_new THEN
        UPDATE public.product_post_items SET verdict = v_new WHERE id = v_item.id;
        -- My Shelf follows the rating (shelfStatusForVerdict in src/lib/shelfFromPost.ts): "Wouldn't repurchase" is
        -- 'tossed' (Tried, not for me), every other rating is NULL (Using). Only the row this post added, for the same
        -- product (or the same typed name) and the same shade, and only while it still sits where the old rating put
        -- it, so a row the member moved by hand is left alone. Unrated before or after: the shelf is not touched.
        IF v_item.verdict IS NOT NULL AND v_new IS NOT NULL THEN
          v_old_status := CASE WHEN v_item.verdict = 'Wouldn''t repurchase' THEN 'tossed' END;
          v_new_status := CASE WHEN v_new = 'Wouldn''t repurchase' THEN 'tossed' END;
          IF v_old_status IS DISTINCT FROM v_new_status THEN
            UPDATE public.shelf_items s
               SET status = v_new_status
             WHERE s.source_post_id = p_post
               AND s.user_id = v_uid
               AND s.status IS NOT DISTINCT FROM v_old_status
               AND ((v_item.product_id IS NOT NULL AND s.product_id = v_item.product_id)
                    OR (v_item.product_id IS NULL AND s.product_id IS NULL
                        AND lower(btrim(s.product_name)) = lower(btrim(coalesce(v_item.free_name, '')))))
               AND lower(btrim(coalesce(s.shade, ''))) = lower(btrim(coalesce(v_item.shade, '')))
               -- The shelf row came from the first rated item with this product and shade.
               AND NOT EXISTS (
                 SELECT 1 FROM public.product_post_items i2
                 WHERE i2.post_id = p_post AND i2.position < v_item.position AND i2.verdict IS NOT NULL
                   AND ((v_item.product_id IS NOT NULL AND i2.product_id = v_item.product_id)
                        OR (v_item.product_id IS NULL AND i2.product_id IS NULL
                            AND lower(btrim(coalesce(i2.free_name, ''))) = lower(btrim(coalesce(v_item.free_name, '')))))
                   AND lower(btrim(coalesce(i2.shade, ''))) = lower(btrim(coalesce(v_item.shade, '')))
               );
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Only these four columns, so the triggers bound to kind, link, page, tried and hidden columns do not fire.
  UPDATE public.product_posts
     SET title = v_title, body = v_body, hashtags = v_tags, edited_at = now()
   WHERE id = p_post;
  RETURN 'ok';
END $fn$;
REVOKE ALL ON FUNCTION public.edit_my_post(uuid, text, text, text[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_my_post(uuid, text, text, text[], jsonb) TO authenticated;

-- =====================================================================================================
-- 5. Help and feedback
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL,
  email text NULL CONSTRAINT feedback_email_check CHECK (email IS NULL OR char_length(email) <= 320),
  message text NOT NULL CONSTRAINT feedback_message_check CHECK (char_length(message) BETWEEN 1 AND 4000),
  page text NULL CONSTRAINT feedback_page_check CHECK (page IS NULL OR char_length(page) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz NULL
);
CREATE INDEX IF NOT EXISTS feedback_created_at_idx ON public.feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS feedback_user_id_idx ON public.feedback (user_id);
REVOKE ALL ON public.feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.feedback TO authenticated;
GRANT UPDATE (handled_at) ON public.feedback TO authenticated;
GRANT ALL ON public.feedback TO service_role;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members send their own feedback" ON public.feedback;
CREATE POLICY "Members send their own feedback" ON public.feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Admins read feedback" ON public.feedback;
CREATE POLICY "Admins read feedback" ON public.feedback FOR SELECT TO authenticated
  USING ((SELECT public.current_user_is_admin()));
DROP POLICY IF EXISTS "Admins mark feedback handled" ON public.feedback;
CREATE POLICY "Admins mark feedback handled" ON public.feedback FOR UPDATE TO authenticated
  USING ((SELECT public.current_user_is_admin())) WITH CHECK ((SELECT public.current_user_is_admin()));

-- =====================================================================================================
-- delete_account_data: the same function as 0025 plus the new tables
-- =====================================================================================================
CREATE OR REPLACE FUNCTION public.delete_account_data(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'delete_account_data: a user id is required' USING ERRCODE = 'null_value_not_allowed';
  END IF;

  -- 0. Other members' "I tried this" posts that point at one of this member's tip posts. The foreign key would set
  --    tried_post_id to NULL, but product_posts_tried_needs_tip_check and product_posts_check_connections refuse a
  --    tried_result with no tip, which would block the whole delete. Detach them here first; the result is kept only
  --    when the post still sits on a tip page.
  UPDATE public.product_posts t
     SET tried_post_id = NULL,
         tried_result = CASE
           WHEN EXISTS (SELECT 1 FROM public.post_pages g WHERE g.id = t.page_id AND g.kind = 'tip') THEN t.tried_result
           ELSE NULL
         END
   WHERE t.user_id <> p_user
     AND t.tried_post_id IN (SELECT p.id FROM public.product_posts p WHERE p.user_id = p_user);

  -- 1. Their posts. Foreign keys remove the items, fires, comments, trend links, reports and notifications about
  --    them; shelf_items.source_post_id becomes NULL; the delete trigger removes the posts' updates.
  DELETE FROM public.product_posts WHERE user_id = p_user;

  -- 2. Their own rows elsewhere.
  DELETE FROM public.product_post_comments      WHERE user_id = p_user;  -- cascades replies and comment fires
  DELETE FROM public.product_post_fires         WHERE user_id = p_user;
  DELETE FROM public.product_post_comment_fires WHERE user_id = p_user;
  DELETE FROM public.saved_posts                WHERE user_id = p_user;
  DELETE FROM public.saved_looks                WHERE user_id = p_user;
  DELETE FROM public.saved_clinics              WHERE user_id = p_user;
  DELETE FROM public.treatment_logs             WHERE user_id = p_user;
  DELETE FROM public.quiz_responses             WHERE user_id = p_user;
  DELETE FROM public.post_votes                 WHERE user_id = p_user;
  DELETE FROM public.post_updates               WHERE user_id = p_user;
  DELETE FROM public.surgery_likes              WHERE user_id = p_user;  -- before their posts, so other posts' counts drop
  DELETE FROM public.surgery_comments           WHERE user_id = p_user;
  DELETE FROM public.surgery_saves              WHERE user_id = p_user;
  DELETE FROM public.surgery_posts              WHERE user_id = p_user;  -- cascades its comments, likes and saves
  DELETE FROM public.posting_blocks             WHERE user_id = p_user;
  DELETE FROM public.notifications              WHERE user_id = p_user;
  DELETE FROM public.blocks                     WHERE blocker_id = p_user OR blocked_id = p_user;
  DELETE FROM public.feedback                   WHERE user_id = p_user;
  DELETE FROM public.founding_members           WHERE user_id = p_user;
  --    Their unused invite codes go, so a code never outlives the member who could hand it out.
  DELETE FROM public.invite_codes               WHERE created_by = p_user AND used_at IS NULL;

  -- 3. Shared rows stay, without their name on them.
  UPDATE public.notifications SET actor_id = NULL WHERE actor_id = p_user;
  UPDATE public.invite_codes SET created_by = NULL WHERE created_by = p_user;  -- used codes keep used_at
  UPDATE public.invite_codes SET used_by = NULL WHERE used_by = p_user;
  UPDATE public.founding_members SET invited_by = NULL WHERE invited_by = p_user;
  --    post_reports_reporter_or_email needs a reporter or an email, so a report with no email keeps its reporter id.
  UPDATE public.post_reports SET reporter_id = NULL WHERE reporter_id = p_user AND contact_email IS NOT NULL;
  UPDATE public.post_reports SET decided_by = NULL WHERE decided_by = p_user;
  UPDATE public.people SET created_by = NULL WHERE created_by = p_user;
  --    trends has a statement trigger that re-syncs every post, so only touch it when there is something to change.
  IF EXISTS (SELECT 1 FROM public.trends WHERE created_by = p_user) THEN
    UPDATE public.trends SET created_by = NULL WHERE created_by = p_user;
  END IF;
  UPDATE public.trend_tag_decisions SET decided_by = NULL WHERE decided_by = p_user;
  UPDATE public.posting_blocks SET created_by = NULL WHERE created_by = p_user;
  --    clinic_intent_has_identity needs a session or a user, so an event with no session keeps its user id.
  UPDATE public.clinic_intent_events SET user_id = NULL WHERE user_id = p_user AND session_id IS NOT NULL;

  -- 4. Pages they created that no remaining post points to. Pages other members' posts use stay as they are.
  DELETE FROM public.post_pages g
   WHERE g.created_by = p_user
     AND NOT EXISTS (SELECT 1 FROM public.product_posts p WHERE p.page_id = g.id);
END $fn$;
REVOKE ALL ON FUNCTION public.delete_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account_data(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';