-- Document libraries: shared library + private per-user library.
-- Apply once in Supabase SQL Editor. Files are stored in a private bucket.

create table if not exists public.library_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  visibility text not null check (visibility in ('shared','personal')),
  title text not null check (char_length(trim(title)) between 1 and 240),
  description text not null default '',
  file_name text not null,
  file_path text not null unique,
  mime_type text not null default 'application/octet-stream',
  file_size bigint not null check (file_size > 0 and file_size <= 52428800),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint library_document_path_scope check (
    (visibility = 'shared' and split_part(file_path, '/', 1) = 'shared')
    or (visibility = 'personal' and split_part(file_path, '/', 1) = 'personal'
        and split_part(file_path, '/', 2) = owner_id::text)
  )
);

create index if not exists library_documents_visibility_created_idx
  on public.library_documents(visibility, created_at desc);
create index if not exists library_documents_owner_created_idx
  on public.library_documents(owner_id, created_at desc);

alter table public.library_documents enable row level security;
revoke all on public.library_documents from anon;
grant select, insert, update, delete on public.library_documents to authenticated;

drop policy if exists "library documents readable by audience" on public.library_documents;
create policy "library documents readable by audience"
on public.library_documents for select to authenticated
using (visibility = 'shared' or owner_id = auth.uid());

drop policy if exists "admins add shared or users add personal documents" on public.library_documents;
create policy "admins add shared or users add personal documents"
on public.library_documents for insert to authenticated
with check (
  (visibility = 'shared' and public.has_role('admin') and owner_id = auth.uid())
  or (visibility = 'personal' and owner_id = auth.uid() and public.is_active_user())
);

drop policy if exists "admins or owners update library documents" on public.library_documents;
create policy "admins or owners update library documents"
on public.library_documents for update to authenticated
using (
  (visibility = 'shared' and public.has_role('admin'))
  or (visibility = 'personal' and owner_id = auth.uid())
)
with check (
  (visibility = 'shared' and public.has_role('admin') and owner_id = auth.uid())
  or (visibility = 'personal' and owner_id = auth.uid())
);

drop policy if exists "admins or owners delete library documents" on public.library_documents;
create policy "admins or owners delete library documents"
on public.library_documents for delete to authenticated
using (
  (visibility = 'shared' and public.has_role('admin'))
  or (visibility = 'personal' and owner_id = auth.uid())
);

insert into storage.buckets (id, name, public, file_size_limit)
values ('library-files', 'library-files', false, 52428800)
on conflict (id) do update
set public = false, file_size_limit = 52428800;

drop policy if exists "library files readable by audience" on storage.objects;
create policy "library files readable by audience"
on storage.objects for select to authenticated
using (
  bucket_id = 'library-files'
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
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text
      and public.is_active_user())
  )
);

drop policy if exists "admins or owners update library files" on storage.objects;
create policy "admins or owners update library files"
on storage.objects for update to authenticated
using (
  bucket_id = 'library-files'
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text)
  )
)
with check (
  bucket_id = 'library-files'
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
  and (
    ((storage.foldername(name))[1] = 'shared' and public.has_role('admin'))
    or
    ((storage.foldername(name))[1] = 'personal'
      and (storage.foldername(name))[2] = auth.uid()::text)
  )
);
