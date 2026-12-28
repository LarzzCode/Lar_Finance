-- Lar Finance V4.2 — Self-Learning Merchant Memory & Trusted Auto-Approve
-- Non-destructive, idempotent migration. Zero modifications to existing transaction rows.

create table if not exists public.merchant_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  merchant_key text not null,
  merchant_label text not null,
  tx_type text not null check (tx_type in ('income', 'expense')),
  category_id integer references public.categories(id) on delete set null,
  wallet_id uuid references public.wallets(id) on delete set null,
  hit_count integer not null default 1 check (hit_count >= 1),
  auto_approve boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, merchant_key, tx_type)
);

create index if not exists idx_merchant_memory_user_id
  on public.merchant_memory(user_id);

create index if not exists idx_merchant_memory_category_id
  on public.merchant_memory(category_id);

create index if not exists idx_merchant_memory_wallet_id
  on public.merchant_memory(wallet_id);

alter table public.merchant_memory enable row level security;

revoke all on table public.merchant_memory from public, anon;
grant select, insert, update, delete on table public.merchant_memory to authenticated;
grant all on table public.merchant_memory to service_role;

drop policy if exists merchant_memory_own_select on public.merchant_memory;
create policy merchant_memory_own_select
  on public.merchant_memory
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists merchant_memory_own_insert on public.merchant_memory;
create policy merchant_memory_own_insert
  on public.merchant_memory
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      wallet_id is null
      or exists (
        select 1 from public.wallets w
        where w.id = wallet_id and w.user_id = (select auth.uid())
      )
    )
    and (
      category_id is null
      or exists (
        select 1 from public.categories c
        where c.id = category_id
          and (c.user_id = (select auth.uid()) or c.user_id is null)
      )
    )
  );

drop policy if exists merchant_memory_own_update on public.merchant_memory;
create policy merchant_memory_own_update
  on public.merchant_memory
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      wallet_id is null
      or exists (
        select 1 from public.wallets w
        where w.id = wallet_id and w.user_id = (select auth.uid())
      )
    )
    and (
      category_id is null
      or exists (
        select 1 from public.categories c
        where c.id = category_id
          and (c.user_id = (select auth.uid()) or c.user_id is null)
      )
    )
  );

drop policy if exists merchant_memory_own_delete on public.merchant_memory;
create policy merchant_memory_own_delete
  on public.merchant_memory
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Idempotently enable Realtime on public.transactions for Dynamic Island auto-approved alerts
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'transactions'
    ) then
      alter publication supabase_realtime add table public.transactions;
    end if;
  end if;
end $$;

-- Drop previous 7-arg signature to prevent ambiguous PostgREST overload
drop function if exists public.confirm_inbox_item(uuid, integer, uuid, numeric, text, date, text[]);

create or replace function public.confirm_inbox_item(
  p_item_id uuid,
  p_category_id integer,
  p_wallet_id uuid,
  p_amount numeric default null,
  p_description text default null,
  p_transaction_date date default null,
  p_tags text[] default null,
  p_trust_merchant boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_item public.transaction_inbox%rowtype;
  v_category_type text;
  v_wallet_name text;
  v_final_amount numeric;
  v_final_desc text;
  v_final_date date;
  v_final_tags text[];
  v_merchant_key text;
  v_new_id integer;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_item
  from public.transaction_inbox
  where id = p_item_id
    and user_id = v_uid
  for update;

  if not found then
    raise exception 'Inbox item not found';
  end if;

  select c.type
  into v_category_type
  from public.categories c
  where c.id = p_category_id
    and (c.user_id = v_uid or c.user_id is null);

  if v_category_type is null then
    raise exception 'Category not available';
  end if;

  select w.name
  into v_wallet_name
  from public.wallets w
  where w.id = p_wallet_id
    and w.user_id = v_uid;

  if v_wallet_name is null then
    raise exception 'Wallet not available';
  end if;

  v_final_amount := coalesce(p_amount, v_item.amount);
  if v_final_amount is null or v_final_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  v_final_desc := coalesce(
    nullif(trim(coalesce(p_description, v_item.description, '')), ''),
    case when v_category_type = 'income' then 'Pemasukan' else 'Pengeluaran' end
  );
  v_final_date := coalesce(p_transaction_date, v_item.transaction_date, current_date);
  v_final_tags := coalesce(p_tags, v_item.tags, '{}'::text[]);

  insert into public.transactions (
    category_id,
    amount,
    transaction_date,
    description,
    payment_method,
    user_id,
    wallet_id,
    tags
  )
  values (
    p_category_id,
    v_final_amount,
    v_final_date,
    v_final_desc,
    v_wallet_name,
    v_uid,
    p_wallet_id,
    v_final_tags
  )
  returning id into v_new_id;

  delete from public.transaction_inbox
  where id = p_item_id
    and user_id = v_uid;

  -- Self-learning merchant memory upsert
  v_merchant_key := lower(trim(regexp_replace(v_final_desc, '[^a-zA-Z0-9]+', ' ', 'g')));
  if length(v_merchant_key) >= 2 then
    insert into public.merchant_memory (
      user_id,
      merchant_key,
      merchant_label,
      tx_type,
      category_id,
      wallet_id,
      hit_count,
      auto_approve,
      last_seen_at,
      updated_at
    )
    values (
      v_uid,
      v_merchant_key,
      left(v_final_desc, 80),
      v_category_type,
      p_category_id,
      p_wallet_id,
      1,
      coalesce(p_trust_merchant, false),
      now(),
      now()
    )
    on conflict (user_id, merchant_key, tx_type) do update
    set
      merchant_label = left(v_final_desc, 80),
      category_id = excluded.category_id,
      wallet_id = excluded.wallet_id,
      hit_count = public.merchant_memory.hit_count + 1,
      auto_approve = case
        when coalesce(p_trust_merchant, false) then true
        else public.merchant_memory.auto_approve
      end,
      last_seen_at = now(),
      updated_at = now();
  end if;

  return v_new_id;
end;
$$;

revoke all on function public.confirm_inbox_item(uuid, integer, uuid, numeric, text, date, text[], boolean) from public, anon;
grant execute on function public.confirm_inbox_item(uuid, integer, uuid, numeric, text, date, text[], boolean) to authenticated;
