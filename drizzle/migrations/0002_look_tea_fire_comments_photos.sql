-- 2026-12-13 Look Tea: fire, comments, up to 4 photos, shelf row per shade. Idempotent.

-- 0) My Shelf: one row per (user, product, shade); NULL shade counts as one value.
alter table public.shelf_items drop constraint if exists shelf_items_user_id_product_id_key;
create unique index if not exists shelf_items_user_product_shade_key
  on public.shelf_items (user_id, product_id, (coalesce(shade, '')));

-- 4) Which photo (0-based) a product's number pin sits on.
alter table public.product_post_items
  add column if not exists pin_photo smallint not null default 0 check (pin_photo between 0 and 3);

-- 1) Fire
create table if not exists public.product_post_fires (
  post_id uuid not null references public.product_posts(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists product_post_fires_user_id_idx on public.product_post_fires (user_id);
grant select, insert, delete on public.product_post_fires to authenticated;
grant all on public.product_post_fires to service_role;
alter table public.product_post_fires enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_post_fires' and policyname = 'Members read their own fires') then
    create policy "Members read their own fires" on public.product_post_fires
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_post_fires' and policyname = 'Members add their own fire') then
    create policy "Members add their own fire" on public.product_post_fires
      for insert to authenticated with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_post_fires' and policyname = 'Members remove their own fire') then
    create policy "Members remove their own fire" on public.product_post_fires
      for delete to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- 2) Comments
create table if not exists public.product_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.product_posts(id) on delete cascade,
  user_id uuid not null,
  parent_id uuid references public.product_post_comments(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists product_post_comments_post_created_idx on public.product_post_comments (post_id, created_at);
create index if not exists product_post_comments_parent_id_idx on public.product_post_comments (parent_id);
create index if not exists product_post_comments_user_id_idx on public.product_post_comments (user_id);
grant select on public.product_post_comments to anon, authenticated;
grant insert, delete on public.product_post_comments to authenticated;
grant all on public.product_post_comments to service_role;
alter table public.product_post_comments enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_post_comments' and policyname = 'Anyone can read post comments') then
    create policy "Anyone can read post comments" on public.product_post_comments
      for select to anon, authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_post_comments' and policyname = 'Members add their own comments') then
    create policy "Members add their own comments" on public.product_post_comments
      for insert to authenticated with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'product_post_comments' and policyname = 'Authors and post owners delete comments') then
    create policy "Authors and post owners delete comments" on public.product_post_comments
      for delete to authenticated using (
        user_id = (select auth.uid())
        or post_id in (select p.id from public.product_posts p where p.user_id = (select auth.uid()))
      );
  end if;
end $$;

-- One level of replies: a reply to a reply attaches to the top-level comment; a reply stays on its parent's post.
create or replace function public.product_post_comments_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_parent public.product_post_comments%rowtype;
begin
  new.content := btrim(new.content);
  if new.parent_id is not null then
    select * into v_parent from public.product_post_comments where id = new.parent_id;
    if not found or v_parent.post_id <> new.post_id then
      raise exception 'A reply must belong to the same post as the comment it answers';
    end if;
    if v_parent.parent_id is not null then
      new.parent_id := v_parent.parent_id;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists product_post_comments_guard on public.product_post_comments;
create trigger product_post_comments_guard
  before insert on public.product_post_comments
  for each row execute function public.product_post_comments_guard();

-- Totals per post for anyone; never who fired.
create or replace function public.look_post_counts(p_post_ids uuid[])
returns table(post_id uuid, fire_count integer, comment_count integer)
language sql stable security definer set search_path = public as $$
  select p.id,
         (select count(*)::int from public.product_post_fires f where f.post_id = p.id),
         (select count(*)::int from public.product_post_comments c where c.post_id = p.id)
    from unnest(p_post_ids) as p(id);
$$;
revoke execute on function public.look_post_counts(uuid[]) from public;
grant execute on function public.look_post_counts(uuid[]) to anon, authenticated, service_role;