-- Require an active profile for every document-library metadata and file operation.
-- This closes the gap where suspended accounts could still read shared files or
-- modify/delete personal files through otherwise valid authenticated sessions.

drop policy if exists "library documents readable by audience" on public.library_documents;
create policy "library documents readable by audience"
on public.library_documents for select to authenticated
using (
  public.is_active_user()
  and (visibility = 'shared' or owner_id = auth.uid())
);

drop policy if exists "admins add shared or users add personal documents" on public.library_documents;
create policy "admins add shared or users add personal documents"
on public.library_documents for insert to authenticated
with check (
  public.is_active_user()
  and (
    (visibility = 'shared' and public.has_role('admin') and owner_id = auth.uid())
    or (visibility = 'personal' and owner_id = auth.uid())
  )
);

drop policy if exists "admins or owners update library documents" on public.library_documents;
create policy "admins or owners update library documents"
on public.library_documents for update to authenticated
using (
  public.is_active_user()
  and (
    (visibility = 'shared' and public.has_role('admin'))
    or (visibility = 'personal' and owner_id = auth.uid())
  )
)
with check (
  public.is_active_user()
  and (
    (visibility = 'shared' and public.has_role('admin') and owner_id = auth.uid())
    or (visibility = 'personal' and owner_id = auth.uid())
  )
);

drop policy if exists "admins or owners delete library documents" on public.library_documents;
create policy "admins or owners delete library documents"
on public.library_documents for delete to authenticated
using (
  public.is_active_user()
  and (
    (visibility = 'shared' and public.has_role('admin'))
    or (visibility = 'personal' and owner_id = auth.uid())
  )
);

drop policy if exists "library files readable by audience" on storage.objects;
create policy "library files readable by audience"
on storage.objects for select to authenticated
using (
  bucket_id = 'library-files'
  and public.is_active_user()
  and (
    (
      (storage.foldername(name))[1] = 'shared'
      and exists (
        select 1 from public.library_documents d
        where d.file_path = name and d.visibility = 'shared'
      )
    )
    or
    (
      (storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text
      and exists (
        select 1 from public.library_documents d
        where d.file_path = name and d.visibility = 'personal'
          and d.owner_id = auth.uid()
      )
    )
  )
);

drop policy if exists "admins upload shared or users upload personal files" on storage.objects;
create policy "admins upload shared or users upload personal files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'library-files'
  and public.is_active_user()
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text)
  )
);

drop policy if exists "admins or owners update library files" on storage.objects;
create policy "admins or owners update library files"
on storage.objects for update to authenticated
using (
  bucket_id = 'library-files'
  and public.is_active_user()
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text)
  )
)
with check (
  bucket_id = 'library-files'
  and public.is_active_user()
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text)
  )
);

drop policy if exists "admins or owners delete library files" on storage.objects;
create policy "admins or owners delete library files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'library-files'
  and public.is_active_user()
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text)
  )
);
