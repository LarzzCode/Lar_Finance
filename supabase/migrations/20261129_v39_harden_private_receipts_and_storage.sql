-- Non-destructive storage security hardening (Lar Finance V3.9).
-- Zero changes to public.transactions or any financial table rows.
-- Converts 'receipts' bucket to private (authenticated owner-only SELECT via Signed URLs)
-- and enforces strict per-user prefix checks on 'avatars' uploads/updates/deletes.

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do update
set public = false;

drop policy if exists receipts_public_read on storage.objects;
drop policy if exists receipts_own_select on storage.objects;

create policy receipts_own_select
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists receipts_own_insert on storage.objects;
create policy receipts_own_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists receipts_own_update on storage.objects;
create policy receipts_own_update
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists receipts_own_delete on storage.objects;
create policy receipts_own_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_own_insert'
  ) then
    create policy avatars_own_insert
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'avatars'
        and name like ((select auth.uid())::text || '-%')
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_own_update'
  ) then
    create policy avatars_own_update
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = 'avatars'
        and name like ((select auth.uid())::text || '-%')
      )
      with check (
        bucket_id = 'avatars'
        and name like ((select auth.uid())::text || '-%')
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_own_delete'
  ) then
    create policy avatars_own_delete
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'avatars'
        and name like ((select auth.uid())::text || '-%')
      );
  end if;
end $$;
