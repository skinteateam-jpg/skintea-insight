-- Records the 2026-12-06 owner-applied Look Tea and post card schema change.
-- Idempotent: safe against the already-updated live schema; not re-run when recorded.

alter table public.product_posts
  add column if not exists title text,
  add column if not exists loved text;

create table if not exists public.product_post_items (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.product_posts(id) on delete cascade,
  position smallint not null check (position between 1 and 20),
  product_id uuid references public.products(id) on delete set null,
  free_name text check (free_name is null or char_length(btrim(free_name)) between 1 and 120),
  shade text check (shade is null or char_length(btrim(shade)) between 1 and 80),
  verdict text not null check (verdict in ('Repurchased', 'Would buy again', 'On the fence', 'Wouldn''t repurchase')),
  is_pr boolean not null default false,
  pin_x numeric(4,3) check (pin_x is null or (pin_x >= 0 and pin_x <= 1)),
  pin_y numeric(4,3) check (pin_y is null or (pin_y >= 0 and pin_y <= 1)),
  created_at timestamptz not null default now(),
  constraint product_post_items_named check (product_id is not null or free_name is not null),
  constraint product_post_items_post_position_key unique (post_id, position)
);

grant select on public.product_post_items to anon, authenticated;
grant insert, delete on public.product_post_items to authenticated;
alter table public.product_post_items enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_post_items'
      and policyname = 'Anyone can read post items'
  ) then
    create policy "Anyone can read post items" on public.product_post_items
      for select using (true);
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_post_items'
      and policyname = 'Post owners add items'
  ) then
    create policy "Post owners add items" on public.product_post_items
      for insert to authenticated
      with check (exists (
        select 1 from public.product_posts p
        where p.id = post_id and p.user_id = auth.uid()
      ));
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_post_items'
      and policyname = 'Post owners delete items'
  ) then
    create policy "Post owners delete items" on public.product_post_items
      for delete to authenticated
      using (exists (
        select 1 from public.product_posts p
        where p.id = post_id and p.user_id = auth.uid()
      ));
  end if;
end $$;

create index if not exists product_post_items_product_id_idx
  on public.product_post_items(product_id);

alter table public.posts
  add column if not exists loved text,
  add column if not exists clinic_id uuid references public.clinics(id) on delete set null;
alter table public.surgery_posts
  add column if not exists loved text,
  add column if not exists clinic_id uuid references public.clinics(id) on delete set null;

grant select (loved, clinic_id), insert (loved, clinic_id), update (loved, clinic_id)
  on public.posts to anon, authenticated;
grant select (loved, clinic_id), insert (loved, clinic_id), update (loved, clinic_id)
  on public.surgery_posts to anon, authenticated;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.saved_posts'::regclass
      and conname = 'saved_posts_post_type_check'
      and contype = 'c'
      and position('''product''' in pg_get_constraintdef(oid)) > 0
  ) then
    alter table public.saved_posts drop constraint if exists saved_posts_post_type_check;
    alter table public.saved_posts add constraint saved_posts_post_type_check
      check (post_type in ('treatment', 'product'));
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'post-photos owners upload'
  ) then
    create policy "post-photos owners upload" on storage.objects
      for insert to authenticated
      with check (bucket_id = 'post-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'post-photos owners delete'
  ) then
    create policy "post-photos owners delete" on storage.objects
      for delete to authenticated
      using (bucket_id = 'post-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
