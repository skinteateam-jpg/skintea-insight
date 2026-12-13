-- 2026-12-13 Look Tea fire/comments: remove the default privileges the rules do not need. Idempotent.
revoke all on public.product_post_fires from anon;
revoke all on public.product_post_fires from authenticated;
grant select, insert, delete on public.product_post_fires to authenticated;

revoke all on public.product_post_comments from anon;
revoke all on public.product_post_comments from authenticated;
grant select on public.product_post_comments to anon;
grant select, insert, delete on public.product_post_comments to authenticated;