-- Storage bucket and Row Level Security for compressed WebP transaction receipt attachments.
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', true)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_public_read'
  ) then
    create policy receipts_public_read
      on storage.objects
      for select
      to public
      using (bucket_id = 'receipts');
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_own_insert'
  ) then
    create policy receipts_own_insert
      on storage.objects
      for insert
      to authenticated
      with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_own_delete'
  ) then
    create policy receipts_own_delete
      on storage.objects
      for delete
      to authenticated
      using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
