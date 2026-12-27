-- Lar Finance V4.1 — Auto-Capture Notifikasi Bank/QRIS/VA ke Transaction Inbox
-- Non-destructive, idempotent migration. Zero modifications to existing transaction rows.

create table if not exists public.inbox_capture_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key_hash text not null unique,
  key_prefix text not null,
  label text not null default 'HP Utama',
  is_active boolean not null default true,
  last_used_at timestamptz,
  capture_count integer not null default 0 check (capture_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_inbox_capture_keys_user_id
  on public.inbox_capture_keys(user_id);

alter table public.inbox_capture_keys enable row level security;

revoke all on table public.inbox_capture_keys from public, anon;
grant select, insert, update, delete on table public.inbox_capture_keys to authenticated;
grant all on table public.inbox_capture_keys to service_role;

drop policy if exists inbox_capture_keys_own_select on public.inbox_capture_keys;
create policy inbox_capture_keys_own_select
  on public.inbox_capture_keys
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists inbox_capture_keys_own_insert on public.inbox_capture_keys;
create policy inbox_capture_keys_own_insert
  on public.inbox_capture_keys
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists inbox_capture_keys_own_update on public.inbox_capture_keys;
create policy inbox_capture_keys_own_update
  on public.inbox_capture_keys
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists inbox_capture_keys_own_delete on public.inbox_capture_keys;
create policy inbox_capture_keys_own_delete
  on public.inbox_capture_keys
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Additive columns on existing transaction_inbox table
alter table public.transaction_inbox
  add column if not exists source_app text,
  add column if not exists raw_title text,
  add column if not exists raw_body text,
  add column if not exists dedupe_hash text,
  add column if not exists captured_at timestamptz not null default now();

create unique index if not exists idx_transaction_inbox_user_dedupe
  on public.transaction_inbox(user_id, dedupe_hash)
  where dedupe_hash is not null;

-- Idempotently enable Realtime inserts/deletes for transaction_inbox
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'transaction_inbox'
    ) then
      alter publication supabase_realtime add table public.transaction_inbox;
    end if;
  end if;
end $$;

-- Enhanced atomic confirmation RPC allowing inline edits before posting to transactions
-- (keeps existing post_inbox_item(uuid, integer, uuid) intact for backward compatibility)
create or replace function public.confirm_inbox_item(
  p_item_id uuid,
  p_category_id integer,
  p_wallet_id uuid,
  p_amount numeric default null,
  p_description text default null,
  p_transaction_date date default null,
  p_tags text[] default null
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

  return v_new_id;
end;
$$;

revoke all on function public.confirm_inbox_item(uuid, integer, uuid, numeric, text, date, text[]) from public, anon;
grant execute on function public.confirm_inbox_item(uuid, integer, uuid, numeric, text, date, text[]) to authenticated;
