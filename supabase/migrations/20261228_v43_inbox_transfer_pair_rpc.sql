-- Lar Finance V4.3 — Atomic Inbox Transfer Pair Confirmation RPC
-- Non-destructive, idempotent migration using SECURITY INVOKER so RLS policies are enforced.

create or replace function public.confirm_inbox_transfer_pair(
  p_outgoing_item_id uuid,
  p_incoming_item_id uuid,
  p_from_wallet_id uuid,
  p_to_wallet_id uuid,
  p_transfer_amount numeric,
  p_admin_fee numeric default 0,
  p_fee_category_id integer default null,
  p_transfer_date date default null,
  p_note text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid;
  v_outgoing public.transaction_inbox%rowtype;
  v_incoming public.transaction_inbox%rowtype;
  v_from_wallet_name text;
  v_to_wallet_name text;
  v_fee_cat_type text;
  v_date date;
  v_note text;
  v_fee numeric;
  v_transfer_id uuid;
  v_fee_tx_id integer := null;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_outgoing_item_id is null or p_incoming_item_id is null or p_outgoing_item_id = p_incoming_item_id then
    raise exception 'Outgoing and incoming inbox items must be distinct';
  end if;

  if p_from_wallet_id is null or p_to_wallet_id is null or p_from_wallet_id = p_to_wallet_id then
    raise exception 'Source and destination wallets must be distinct';
  end if;

  if p_transfer_amount is null or p_transfer_amount <= 0 then
    raise exception 'Transfer amount must be greater than zero';
  end if;

  v_fee := coalesce(p_admin_fee, 0);
  if v_fee < 0 then
    raise exception 'Admin fee cannot be negative';
  end if;

  -- Lock both inbox rows in deterministic ID order to avoid deadlocks
  perform 1
  from public.transaction_inbox
  where id in (p_outgoing_item_id, p_incoming_item_id)
    and user_id = v_uid
  order by id
  for update;

  select *
  into v_outgoing
  from public.transaction_inbox
  where id = p_outgoing_item_id
    and user_id = v_uid;

  if not found then
    raise exception 'Outgoing inbox item not found';
  end if;

  select *
  into v_incoming
  from public.transaction_inbox
  where id = p_incoming_item_id
    and user_id = v_uid;

  if not found then
    raise exception 'Incoming inbox item not found';
  end if;

  if v_outgoing.type <> 'expense' or v_incoming.type <> 'income' then
    raise exception 'Transfer pair must consist of one expense and one income item';
  end if;

  select w.name
  into v_from_wallet_name
  from public.wallets w
  where w.id = p_from_wallet_id
    and w.user_id = v_uid;

  if v_from_wallet_name is null then
    raise exception 'Source wallet not available';
  end if;

  select w.name
  into v_to_wallet_name
  from public.wallets w
  where w.id = p_to_wallet_id
    and w.user_id = v_uid;

  if v_to_wallet_name is null then
    raise exception 'Destination wallet not available';
  end if;

  v_date := coalesce(p_transfer_date, v_incoming.transaction_date, v_outgoing.transaction_date, current_date);
  v_note := nullif(trim(coalesce(p_note, '')), '');

  insert into public.transfers (
    user_id,
    from_wallet_id,
    to_wallet_id,
    amount,
    transfer_date,
    note
  )
  values (
    v_uid,
    p_from_wallet_id,
    p_to_wallet_id,
    p_transfer_amount,
    v_date,
    coalesce(v_note, 'Transfer otomatis ' || v_from_wallet_name || ' → ' || v_to_wallet_name)
  )
  returning id into v_transfer_id;

  if v_fee > 0 and p_fee_category_id is not null then
    select c.type
    into v_fee_cat_type
    from public.categories c
    where c.id = p_fee_category_id
      and (c.user_id = v_uid or c.user_id is null);

    if v_fee_cat_type <> 'expense' or v_fee_cat_type is null then
      raise exception 'Admin fee category must be an accessible expense category';
    end if;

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
      p_fee_category_id,
      v_fee,
      v_date,
      left('Biaya admin transfer ' || v_from_wallet_name || ' → ' || v_to_wallet_name, 180),
      v_from_wallet_name,
      v_uid,
      p_from_wallet_id,
      array['biaya-admin', 'transfer-auto']
    )
    returning id into v_fee_tx_id;
  end if;

  delete from public.transaction_inbox
  where id in (p_outgoing_item_id, p_incoming_item_id)
    and user_id = v_uid;

  return jsonb_build_object(
    'transfer_id', v_transfer_id,
    'fee_transaction_id', v_fee_tx_id
  );
end;
$$;

revoke all on function public.confirm_inbox_transfer_pair(uuid, uuid, uuid, uuid, numeric, numeric, integer, date, text) from public, anon;
grant execute on function public.confirm_inbox_transfer_pair(uuid, uuid, uuid, uuid, numeric, numeric, integer, date, text) to authenticated;
