-- Mboineki LMS: additive assessment, rubric and multi-file support.
-- Existing learning activities, submissions, grades and school data are preserved.

alter table public.learning_activity_submissions
  add column if not exists response_data jsonb not null default '{}'::jsonb,
  add column if not exists rubric_scores jsonb not null default '{}'::jsonb,
  add column if not exists auto_graded boolean not null default false;

create table if not exists public.learning_activity_assessment_keys (
  activity_id uuid primary key references public.learning_activities(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions)='array'),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists learning_assessment_keys_school_idx
  on public.learning_activity_assessment_keys(school_id);

create table if not exists public.learning_activity_files (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.learning_activities(id) on delete cascade,
  submission_id uuid references public.learning_activity_submissions(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id),
  object_path text not null unique,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  check (split_part(object_path,'/',1)=school_id::text),
  check (split_part(object_path,'/',3)=uploader_id::text)
);
create index if not exists learning_activity_files_activity_idx
  on public.learning_activity_files(school_id,activity_id,created_at desc);
create index if not exists learning_activity_files_submission_idx
  on public.learning_activity_files(submission_id) where submission_id is not null;

alter table public.learning_activity_assessment_keys enable row level security;
alter table public.learning_activity_files enable row level security;

drop policy if exists learning_assessment_keys_staff_read on public.learning_activity_assessment_keys;
create policy learning_assessment_keys_staff_read on public.learning_activity_assessment_keys
for select to authenticated using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or (p.school_id=learning_activity_assessment_keys.school_id and
          (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN')))))
);
drop policy if exists learning_assessment_keys_staff_insert on public.learning_activity_assessment_keys;
create policy learning_assessment_keys_staff_insert on public.learning_activity_assessment_keys
for insert to authenticated with check (
  created_by=auth.uid()
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or (p.school_id=learning_activity_assessment_keys.school_id and
          (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN')))))
  and exists(select 1 from public.learning_activities a where a.id=activity_id and a.school_id=learning_activity_assessment_keys.school_id)
);
drop policy if exists learning_assessment_keys_staff_update on public.learning_activity_assessment_keys;
create policy learning_assessment_keys_staff_update on public.learning_activity_assessment_keys
for update to authenticated using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or (p.school_id=learning_activity_assessment_keys.school_id and
          (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN')))))
) with check (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or (p.school_id=learning_activity_assessment_keys.school_id and
          (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN')))))
);
drop policy if exists learning_assessment_keys_staff_delete on public.learning_activity_assessment_keys;
create policy learning_assessment_keys_staff_delete on public.learning_activity_assessment_keys
for delete to authenticated using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or (p.school_id=learning_activity_assessment_keys.school_id and p.platform_role='SCHOOL_ADMIN')))
);

drop policy if exists learning_activity_files_school_read on public.learning_activity_files;
create policy learning_activity_files_school_read on public.learning_activity_files
for select to authenticated using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN' or p.school_id=learning_activity_files.school_id))
);
drop policy if exists learning_activity_files_authorised_insert on public.learning_activity_files;
create policy learning_activity_files_authorised_insert on public.learning_activity_files
for insert to authenticated with check (
  uploader_id=auth.uid()
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or p.school_id=learning_activity_files.school_id))
  and exists(select 1 from public.learning_activities a
    where a.id=learning_activity_files.activity_id and a.school_id=learning_activity_files.school_id)
  and (
    (submission_id is null and exists(select 1 from public.profiles p where p.id=auth.uid()
      and (p.platform_role='MASTER_SUPER_ADMIN' or (p.school_id=learning_activity_files.school_id
        and (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN'))))))
    or
    (submission_id is not null and exists(select 1 from public.learning_activity_submissions s
      where s.id=learning_activity_files.submission_id and s.activity_id=learning_activity_files.activity_id
        and s.school_id=learning_activity_files.school_id and s.learner_id=auth.uid()))
  )
);
drop policy if exists learning_activity_files_authorised_delete on public.learning_activity_files;
create policy learning_activity_files_authorised_delete on public.learning_activity_files
for delete to authenticated using (
  uploader_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN'
      or (p.school_id=learning_activity_files.school_id and p.platform_role='SCHOOL_ADMIN')))
);

-- Private bucket: accepts any MIME type. The app applies a 100 MB per-file limit.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('learning-experience-files','learning-experience-files',false,104857600,null)
on conflict (id) do update set public=false,file_size_limit=104857600,allowed_mime_types=null;

drop policy if exists learning_experience_files_school_read on storage.objects;
create policy learning_experience_files_school_read on storage.objects
for select to authenticated using (
  bucket_id='learning-experience-files'
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN' or p.school_id::text=split_part(name,'/',1)))
);
drop policy if exists learning_experience_files_school_insert on storage.objects;
create policy learning_experience_files_school_insert on storage.objects
for insert to authenticated with check (
  bucket_id='learning-experience-files'
  and split_part(name,'/',3)=auth.uid()::text
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN' or p.school_id::text=split_part(name,'/',1)))
);
drop policy if exists learning_experience_files_owner_delete on storage.objects;
create policy learning_experience_files_owner_delete on storage.objects
for delete to authenticated using (
  bucket_id='learning-experience-files'
  and split_part(name,'/',3)=auth.uid()::text
);

-- Keep answer keys in a staff-only table. Learners receive question prompts/options
-- from learning_activities.settings, never the correct answers.
create or replace function public.auto_grade_learning_submission()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  answer_key jsonb;
  question jsonb;
  answer_value text;
  correct_value text;
  earned numeric(8,2) := 0;
  maximum numeric(8,2);
  question_points numeric(8,2);
  marked_count integer := 0;
begin
  select k.questions, a.max_grade
    into answer_key, maximum
    from public.learning_activity_assessment_keys k
    join public.learning_activities a on a.id=k.activity_id and a.school_id=k.school_id
   where k.activity_id=new.activity_id and k.school_id=new.school_id;

  if not found or jsonb_typeof(new.response_data) <> 'object' then
    return new;
  end if;

  for question in select value from jsonb_array_elements(answer_key)
  loop
    if upper(coalesce(question->>'type','')) not in ('MULTIPLE_CHOICE','TRUE_FALSE','SHORT_ANSWER') then
      continue;
    end if;
    answer_value := coalesce(new.response_data->>(question->>'id'),'');
    correct_value := coalesce(question->>'correct_answer','');
    question_points := greatest(0,coalesce((question->>'points')::numeric,0));
    if upper(coalesce(question->>'type',''))='SHORT_ANSWER' then
      if lower(regexp_replace(trim(answer_value),'\s+',' ','g')) =
         lower(regexp_replace(trim(correct_value),'\s+',' ','g')) then
        earned := earned + question_points;
      end if;
    elsif lower(trim(answer_value))=lower(trim(correct_value)) then
      earned := earned + question_points;
    end if;
    marked_count := marked_count + 1;
  end loop;

  if marked_count>0 then
    new.grade := least(earned,coalesce(maximum,earned));
    new.auto_graded := true;
    new.graded_at := now();
    new.feedback := concat_ws(E'\n',nullif(new.feedback,''),'Automatically marked objective-question score. Educator review may still be required for written work.');
    -- Keep status SUBMITTED: the submission still awaits educator review/approval.
  end if;
  return new;
end;
$$;

drop trigger if exists learning_submission_auto_grade on public.learning_activity_submissions;
create trigger learning_submission_auto_grade
before insert on public.learning_activity_submissions
for each row execute function public.auto_grade_learning_submission();

grant select,insert,update,delete on public.learning_activity_assessment_keys to authenticated;
grant select,insert,delete on public.learning_activity_files to authenticated;

-- Once a learner submits answers, authorised staff may grade them but may not
-- silently rewrite the learner's original structured answers.
create or replace function public.protect_learning_submission_answers()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.response_data is distinct from old.response_data then
    raise exception 'Submitted objective-question answers are immutable.';
  end if;
  return new;
end;
$$;
drop trigger if exists learning_submission_answers_immutable on public.learning_activity_submissions;
create trigger learning_submission_answers_immutable
before update on public.learning_activity_submissions
for each row execute function public.protect_learning_submission_answers();
