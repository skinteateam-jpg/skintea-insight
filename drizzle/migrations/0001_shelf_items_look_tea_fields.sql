-- 2026-12-13: My Shelf fields for items added from a Look Tea post. Idempotent; existing rows are not backfilled.
alter table public.shelf_items
  add column if not exists is_pr boolean not null default false,
  add column if not exists rebought_at timestamptz,
  add column if not exists shade text,
  add column if not exists source_post_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'shelf_items_source_post_id_fkey'
      and conrelid = 'public.shelf_items'::regclass
  ) then
    alter table public.shelf_items
      add constraint shelf_items_source_post_id_fkey
      foreign key (source_post_id) references public.product_posts(id) on delete set null;
  end if;
end $$;

create index if not exists shelf_items_source_post_id_idx on public.shelf_items(source_post_id);