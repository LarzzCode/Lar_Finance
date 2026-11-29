-- Lar Finance V3.9 - Supabase RLS & Storage Preflight Audit
-- READ-ONLY audit queries (100% SELECT). Zero mutations, zero table modifications.
-- Run manually in Supabase SQL Editor to verify RLS and bucket privacy status.

-- 1) Inspect RLS state across all 19 Lar Finance public tables.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'profiles',
    'wallets',
    'categories',
    'transactions',
    'budgets',
    'subscriptions',
    'goals',
    'transfers',
    'recurring_transactions',
    'category_rules',
    'wallet_adjustments',
    'transaction_trash',
    'sinking_funds',
    'sinking_fund_contributions',
    'debts',
    'debt_payments',
    'net_worth_items',
    'transaction_inbox',
    'financial_notes'
  )
order by c.relname;

-- 2) Inspect active RLS policies across public tables.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles',
    'wallets',
    'categories',
    'transactions',
    'budgets',
    'subscriptions',
    'goals',
    'transfers',
    'recurring_transactions',
    'category_rules',
    'wallet_adjustments',
    'transaction_trash',
    'sinking_funds',
    'sinking_fund_contributions',
    'debts',
    'debt_payments',
    'net_worth_items',
    'transaction_inbox',
    'financial_notes'
  )
order by tablename, policyname;

-- 3) Inspect Supabase Storage bucket visibility ('receipts' should be public = false; 'avatars' public = true).
select
  id,
  name,
  public,
  created_at
from storage.buckets
where id in ('receipts', 'avatars')
order by id;

-- 4) Inspect Supabase Storage object policies for 'receipts' and 'avatars'.
select
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
order by policyname;

-- 5) Check core financial rows missing an owner (categories with user_id IS NULL are intentional global system categories).
select 'transactions' as table_name, count(*) as rows_without_owner from public.transactions where user_id is null
union all
select 'wallets', count(*) from public.wallets where user_id is null
union all
select 'budgets', count(*) from public.budgets where user_id is null
union all
select 'subscriptions', count(*) from public.subscriptions where user_id is null
union all
select 'goals', count(*) from public.goals where user_id is null;
