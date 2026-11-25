-- Baseline schema and Row Level Security for core Lar Finance tables.
-- Uses IF NOT EXISTS so existing production databases remain untouched while new deployments stay reproducible.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  updated_at timestamptz default now()
);

alter table public.profiles enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_own_all'
  ) then
    create policy profiles_own_all
      on public.profiles
      for all
      to authenticated
      using (id = auth.uid())
      with check (id = auth.uid());
  end if;
end $$;

create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  saldo_awal numeric not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_wallets_user_created
  on public.wallets(user_id, created_at);

alter table public.wallets enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'wallets' and policyname = 'wallets_own_all'
  ) then
    create policy wallets_own_all
      on public.wallets
      for all
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create table if not exists public.categories (
  id serial primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('income', 'expense')),
  icon text default 'LayoutGrid',
  created_at timestamptz not null default now()
);

create index if not exists idx_categories_user_type
  on public.categories(user_id, type);

alter table public.categories enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'categories' and policyname = 'categories_read_system_or_own'
  ) then
    create policy categories_read_system_or_own
      on public.categories
      for select
      to authenticated
      using (user_id is null or user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'categories' and policyname = 'categories_write_own'
  ) then
    create policy categories_write_own
      on public.categories
      for all
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create table if not exists public.transactions (
  id serial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id integer references public.categories(id) on delete restrict,
  wallet_id uuid references public.wallets(id) on delete restrict,
  amount numeric not null check (amount > 0),
  transaction_date date not null default current_date,
  description text,
  payment_method text,
  tags text[] default '{}',
  split_group_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date
  on public.transactions(user_id, transaction_date desc, created_at desc);

alter table public.transactions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'transactions' and policyname = 'transactions_own_all'
  ) then
    create policy transactions_own_all
      on public.transactions
      for all
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create table if not exists public.budgets (
  id serial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id integer not null references public.categories(id) on delete restrict,
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_budgets_user_category
  on public.budgets(user_id, category_id);

alter table public.budgets enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'budgets' and policyname = 'budgets_own_all'
  ) then
    create policy budgets_own_all
      on public.budgets
      for all
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create table if not exists public.subscriptions (
  id serial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id integer references public.categories(id) on delete restrict,
  name text not null,
  amount numeric not null check (amount > 0),
  payment_method text default 'Rutin',
  due_date integer not null check (due_date between 1 and 31),
  created_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'subscriptions' and policyname = 'subscriptions_own_all'
  ) then
    create policy subscriptions_own_all
      on public.subscriptions
      for all
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create table if not exists public.goals (
  id serial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  target_amount numeric not null check (target_amount > 0),
  current_amount numeric not null default 0,
  emoji text default '🎯',
  color text default 'indigo',
  created_at timestamptz not null default now()
);

alter table public.goals enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'goals' and policyname = 'goals_own_all'
  ) then
    create policy goals_own_all
      on public.goals
      for all
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;
