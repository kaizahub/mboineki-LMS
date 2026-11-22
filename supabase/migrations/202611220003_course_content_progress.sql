-- Learner completion tracking for recursively authored course content.
create table if not exists public.course_content_progress (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 subject_id uuid not null references public.subjects(id) on delete cascade,
 node_id uuid not null references public.course_content_nodes(id) on delete cascade,
 learner_id uuid not null references public.profiles(id) on delete cascade,
 completed_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 unique(learner_id,node_id)
);
create index if not exists course_content_progress_learner_course_idx
 on public.course_content_progress(school_id,subject_id,learner_id);
alter table public.course_content_progress enable row level security;
grant select,insert,update,delete on public.course_content_progress to authenticated;
drop policy if exists course_content_progress_read on public.course_content_progress;
create policy course_content_progress_read on public.course_content_progress for select to authenticated using (
 public.is_master_super_admin() or (
 school_id=public.current_user_school_id() and public.is_active_school_member() and (
 learner_id=auth.uid()
 or exists(select 1 from public.profiles p where p.id=auth.uid() and (p.platform_role='SCHOOL_ADMIN' or p.role in ('ADMIN','TUTOR')))
 )
 )
);
drop policy if exists course_content_progress_insert on public.course_content_progress;
create policy course_content_progress_insert on public.course_content_progress for insert to authenticated with check (
 learner_id=auth.uid()
 and school_id=public.current_user_school_id()
 and public.is_active_school_member()
 and exists(select 1 from public.academic_learner_subjects r
   where r.learner_id=auth.uid() and r.school_id=course_content_progress.school_id and r.subject_id=course_content_progress.subject_id)
 and exists(select 1 from public.course_content_nodes n
   where n.id=course_content_progress.node_id and n.school_id=course_content_progress.school_id
     and n.subject_id=course_content_progress.subject_id and n.is_published)
);
drop policy if exists course_content_progress_update on public.course_content_progress;
create policy course_content_progress_update on public.course_content_progress for update to authenticated using (
 learner_id=auth.uid() and school_id=public.current_user_school_id() and public.is_active_school_member()
 and exists(select 1 from public.academic_learner_subjects r where r.learner_id=auth.uid() and r.school_id=course_content_progress.school_id and r.subject_id=course_content_progress.subject_id)
 and exists(select 1 from public.course_content_nodes n where n.id=course_content_progress.node_id and n.school_id=course_content_progress.school_id and n.subject_id=course_content_progress.subject_id and n.is_published)
) with check (
 learner_id=auth.uid() and school_id=public.current_user_school_id() and public.is_active_school_member()
 and exists(select 1 from public.academic_learner_subjects r where r.learner_id=auth.uid() and r.school_id=course_content_progress.school_id and r.subject_id=course_content_progress.subject_id)
 and exists(select 1 from public.course_content_nodes n where n.id=course_content_progress.node_id and n.school_id=course_content_progress.school_id and n.subject_id=course_content_progress.subject_id and n.is_published)
);
drop policy if exists course_content_progress_delete on public.course_content_progress;
create policy course_content_progress_delete on public.course_content_progress for delete to authenticated using (
 learner_id=auth.uid() and school_id=public.current_user_school_id() and public.is_active_school_member()
);
NOTIFY pgrst, 'reload schema';
