-- =====================================================================
-- IUSF 2027 — Storage bucket for public website media
-- (faculty banners, faculty card images, university logo)
-- Public read; only super_admin / editor can upload, replace or delete.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-media', 'public-media', true, 5242880,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public-media: public read" on storage.objects;
create policy "public-media: public read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'public-media');

drop policy if exists "public-media: editors upload" on storage.objects;
create policy "public-media: editors upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'public-media' and (select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "public-media: editors update" on storage.objects;
create policy "public-media: editors update" on storage.objects
  for update to authenticated
  using (bucket_id = 'public-media' and (select private.has_admin_role('super_admin', 'editor')))
  with check (bucket_id = 'public-media' and (select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "public-media: editors delete" on storage.objects;
create policy "public-media: editors delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'public-media' and (select private.has_admin_role('super_admin', 'editor')));
