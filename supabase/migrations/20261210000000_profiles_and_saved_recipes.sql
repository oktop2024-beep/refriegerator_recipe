create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text check (char_length(nickname) between 2 and 20),
  allergies text[] not null default '{}',
  diet_tags text[] not null default '{}',
  default_servings int not null default 2 check (default_servings between 1 and 6),
  updated_at timestamptz not null default now()
);

create table public.saved_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  recipe_json jsonb not null check (pg_column_size(recipe_json) < 60000),
  source_ingredients text[] not null default '{}',
  dedupe_key text not null,
  memo text check (char_length(memo) <= 500),
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index saved_recipes_user_created_idx on public.saved_recipes (user_id, created_at desc);

revoke all on public.profiles, public.saved_recipes from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.saved_recipes to authenticated;

alter table public.profiles enable row level security;
alter table public.saved_recipes enable row level security;

create policy "own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "own recipes" on public.saved_recipes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
