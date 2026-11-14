
-- Mboineki LMS: private storage for resources shared inside a live classroom.
-- Apply in the Supabase SQL Editor before using classroom file imports.
insert into storage.buckets (id, name, public, file_size_limit)
values ('classroom-assets', 'classroom-assets', false, 104857600)
on conflict (id) do update
set public = false,
    file_size_limit = 104857600;

drop policy if exists "Authenticated users can upload classroom assets" on storage.objects;
create policy "Authenticated users can upload classroom assets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'classroom-assets'
  and (
    public.is_platform_super_admin()
    or (public.is_active_school_member() and (storage.foldername(name))[1] = public.current_school_id()::text)
    or (
      (storage.foldername(name))[1] = 'global-classroom'
      and public.is_active_school_member()
      and public.current_school_id() = '00000000-0000-4000-8000-000000000001'::uuid
    )
  )
);

drop policy if exists "Authenticated users can read classroom assets" on storage.objects;
create policy "Authenticated users can read classroom assets"
on storage.objects for select to authenticated
using (
  bucket_id = 'classroom-assets'
  and (
    public.is_platform_super_admin()
    or (storage.foldername(name))[1] = public.current_school_id()::text
    or (
      (storage.foldername(name))[1] = 'global-classroom'
      and public.current_school_id() = '00000000-0000-4000-8000-000000000001'::uuid
    )
  )
);

-- The bucket is private. No anonymous access or public file URLs are enabled.
-- Storage paths are school-id / room-id / user-id / filename. Root admins can access all school folders.
