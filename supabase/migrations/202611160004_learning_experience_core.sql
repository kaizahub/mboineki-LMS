-- Mboineki LMS: additive learning-experience foundation.
-- Preserves existing curriculum, assessments, school records and classroom tables.

create table if not exists public.learning_activities (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 240),
  description text not null default '',
  activity_type text not null check (activity_type in
    ('PAGE','FILE','URL','VIDEO','AUDIO','ASSIGNMENT','QUIZ','FORUM','CHOICE','GLOSSARY','DATABASE','WIKI','WORKSHOP','SCORM','EXTERNAL_TOOL')),
  resource_url text,
  due_at timestamptz,
  max_grade numeric(8,2) not null default 0 check (max_grade >= 0),
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'DRAFT' check (status in ('DRAFT','PUBLISHED','ARCHIVED')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists learning_activities_school_status_idx
  on public.learning_activities(school_id,status,created_at desc);
create index if not exists learning_activities_due_idx
  on public.learning_activities(school_id,due_at) where due_at is not null;

create table if not exists public.learning_activity_submissions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.learning_activities(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  learner_id uuid not null references public.profiles(id) on delete cascade,
  response_text text not null default '',
  attachment_path text,
  status text not null default 'SUBMITTED' check (status in ('DRAFT','SUBMITTED','RETURNED','GRADED')),
  grade numeric(8,2) check (grade is null or grade >= 0),
  feedback text not null default '',
  submitted_at timestamptz not null default now(),
  graded_by uuid references public.profiles(id),
  graded_at timestamptz,
  unique(activity_id,learner_id)
);
create index if not exists learning_submissions_school_activity_idx
  on public.learning_activity_submissions(school_id,activity_id,submitted_at desc);
create index if not exists learning_submissions_learner_idx
  on public.learning_activity_submissions(learner_id,submitted_at desc);

create table if not exists public.learning_activity_completions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.learning_activities(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  learner_id uuid not null references public.profiles(id) on delete cascade,
  completed_at timestamptz not null default now(),
  unique(activity_id,learner_id)
);
create index if not exists learning_completions_learner_idx
  on public.learning_activity_completions(school_id,learner_id,completed_at desc);

create table if not exists public.learning_discussion_posts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  activity_id uuid references public.learning_activities(id) on delete cascade,
  parent_id uuid references public.learning_discussion_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists learning_discussions_school_idx
  on public.learning_discussion_posts(school_id,created_at desc);
create index if not exists learning_discussions_thread_idx
  on public.learning_discussion_posts(parent_id,created_at);

create table if not exists public.learning_calendar_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 240),
  description text not null default '',
  event_type text not null default 'GENERAL' check (event_type in ('GENERAL','LESSON','ASSESSMENT','DEADLINE','MEETING','LIVE_CLASS')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index if not exists learning_calendar_school_start_idx
  on public.learning_calendar_events(school_id,starts_at);

-- All browser access is constrained to the authenticated user's active school.
-- Master Super Admin has platform-wide authority; school staff are school-scoped.
alter table public.learning_activities enable row level security;
alter table public.learning_activity_submissions enable row level security;
alter table public.learning_activity_completions enable row level security;
alter table public.learning_discussion_posts enable row level security;
alter table public.learning_calendar_events enable row level security;

drop policy if exists learning_activities_read on public.learning_activities;
create policy learning_activities_read on public.learning_activities for select to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activities.school_id and p.status='ACTIVE'
    and (learning_activities.status='PUBLISHED' or learning_activities.created_by=auth.uid() or p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);

drop policy if exists learning_activities_insert on public.learning_activities;
create policy learning_activities_insert on public.learning_activities for insert to authenticated
with check (
  created_by=auth.uid()
  and (
    exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
    or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activities.school_id and p.status='ACTIVE'
      and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
  )
);

drop policy if exists learning_activities_update on public.learning_activities;
create policy learning_activities_update on public.learning_activities for update to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activities.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
)
with check (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activities.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);

drop policy if exists learning_activities_delete on public.learning_activities;
create policy learning_activities_delete on public.learning_activities for delete to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activities.school_id and p.status='ACTIVE' and p.platform_role='SCHOOL_ADMIN')
);

drop policy if exists learning_submissions_read on public.learning_activity_submissions;
create policy learning_submissions_read on public.learning_activity_submissions for select to authenticated
using (
  learner_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_submissions.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);
drop policy if exists learning_submissions_insert on public.learning_activity_submissions;
create policy learning_submissions_insert on public.learning_activity_submissions for insert to authenticated
with check (
  learner_id=auth.uid()
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_submissions.school_id
    and p.status='ACTIVE' and p.role in ('STUDENT','STUDENT_FREE'))
  and exists(select 1 from public.learning_activities a where a.id=activity_id and a.school_id=learning_activity_submissions.school_id and a.status='PUBLISHED')
);
drop policy if exists learning_submissions_update on public.learning_activity_submissions;
create policy learning_submissions_update on public.learning_activity_submissions for update to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_submissions.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
)
with check (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_submissions.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);

drop policy if exists learning_completions_read on public.learning_activity_completions;
create policy learning_completions_read on public.learning_activity_completions for select to authenticated
using (
  learner_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_completions.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);
drop policy if exists learning_completions_insert on public.learning_activity_completions;
create policy learning_completions_insert on public.learning_activity_completions for insert to authenticated
with check (
  learner_id=auth.uid()
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_completions.school_id
    and p.status='ACTIVE' and p.role in ('STUDENT','STUDENT_FREE'))
  and exists(select 1 from public.learning_activities a where a.id=activity_id and a.school_id=learning_activity_completions.school_id and a.status='PUBLISHED')
);
drop policy if exists learning_completions_delete on public.learning_activity_completions;
create policy learning_completions_delete on public.learning_activity_completions for delete to authenticated
using (
  learner_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_activity_completions.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);

drop policy if exists learning_discussions_read on public.learning_discussion_posts;
create policy learning_discussions_read on public.learning_discussion_posts for select to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_discussion_posts.school_id and p.status='ACTIVE')
);
drop policy if exists learning_discussions_insert on public.learning_discussion_posts;
create policy learning_discussions_insert on public.learning_discussion_posts for insert to authenticated
with check (
  author_id=auth.uid()
  and (
    exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
    or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_discussion_posts.school_id and p.status='ACTIVE')
  )
);
drop policy if exists learning_discussions_update on public.learning_discussion_posts;
create policy learning_discussions_update on public.learning_discussion_posts for update to authenticated
using (
  author_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_discussion_posts.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
)
with check (
  author_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_discussion_posts.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);
drop policy if exists learning_discussions_delete on public.learning_discussion_posts;
create policy learning_discussions_delete on public.learning_discussion_posts for delete to authenticated
using (
  author_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_discussion_posts.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);

drop policy if exists learning_calendar_read on public.learning_calendar_events;
create policy learning_calendar_read on public.learning_calendar_events for select to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_calendar_events.school_id and p.status='ACTIVE')
);
drop policy if exists learning_calendar_insert on public.learning_calendar_events;
create policy learning_calendar_insert on public.learning_calendar_events for insert to authenticated
with check (
  created_by=auth.uid()
  and (
    exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
    or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_calendar_events.school_id and p.status='ACTIVE'
      and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
  )
);
drop policy if exists learning_calendar_update on public.learning_calendar_events;
create policy learning_calendar_update on public.learning_calendar_events for update to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_calendar_events.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or (p.role='TUTOR' and learning_calendar_events.created_by=auth.uid())))
)
with check (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_calendar_events.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);
drop policy if exists learning_calendar_delete on public.learning_calendar_events;
create policy learning_calendar_delete on public.learning_calendar_events for delete to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_calendar_events.school_id and p.status='ACTIVE' and p.platform_role='SCHOOL_ADMIN')
);


-- Integrity guards complement RLS: relationships and grades must remain
-- within one school even if a privileged client submits malformed payloads.
create or replace function public.validate_learning_submission()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  activity_school uuid;
  activity_max_grade numeric(8,2);
  activity_status text;
  learner_school uuid;
  learner_status text;
  learner_role text;
  grader_school uuid;
  grader_platform_role text;
  grader_role text;
begin
  select school_id, max_grade, status
    into activity_school, activity_max_grade, activity_status
    from public.learning_activities
   where id = new.activity_id;

  if not found then
    raise exception 'Learning activity does not exist.';
  end if;

  if activity_school <> new.school_id then
    raise exception 'Submission and activity must belong to the same school.';
  end if;

  select school_id, status, role
    into learner_school, learner_status, learner_role
    from public.profiles
   where id = new.learner_id;

  if not found
     or learner_school is distinct from new.school_id
     or learner_status <> 'ACTIVE'
     or learner_role not in ('STUDENT','STUDENT_FREE') then
    raise exception 'Submission learner must be an active learner in the same school.';
  end if;

  if tg_op = 'INSERT' and activity_status <> 'PUBLISHED' then
    raise exception 'Only published activities accept submissions.';
  end if;

  if tg_op = 'UPDATE' and (
       new.activity_id is distinct from old.activity_id
    or new.school_id is distinct from old.school_id
    or new.learner_id is distinct from old.learner_id
    or new.response_text is distinct from old.response_text
    or new.attachment_path is distinct from old.attachment_path
    or new.submitted_at is distinct from old.submitted_at
  ) then
    raise exception 'A submitted learner response cannot be reassigned or rewritten by a grader.';
  end if;

  if new.status = 'GRADED' and (new.graded_by is null or new.graded_at is null) then
    raise exception 'A graded submission must record its grader and grading time.';
  end if;

  if new.grade is not null and (new.grade < 0 or new.grade > activity_max_grade) then
    raise exception 'Grade must be between zero and the activity maximum grade (%).', activity_max_grade;
  end if;

  if new.status = 'GRADED' and new.grade is null then
    raise exception 'A graded submission must have a grade.';
  end if;

  if new.graded_by is not null then
    if auth.uid() is not null and new.graded_by <> auth.uid() then
      raise exception 'The grader must be the authenticated user performing the grading action.';
    end if;
    select school_id, platform_role, role
      into grader_school, grader_platform_role, grader_role
      from public.profiles
     where id = new.graded_by;

    if not found
       or not (
         grader_platform_role = 'MASTER_SUPER_ADMIN'
         or (grader_school = new.school_id and
             (grader_platform_role = 'SCHOOL_ADMIN' or grader_role = 'TUTOR' or grader_role = 'ADMIN'))
       ) then
      raise exception 'Only an authorised school educator or Master Super Admin may grade submissions.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists learning_submission_integrity on public.learning_activity_submissions;
create trigger learning_submission_integrity
before insert or update on public.learning_activity_submissions
for each row execute function public.validate_learning_submission();

create or replace function public.validate_learning_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  activity_school uuid;
  activity_status text;
  learner_school uuid;
  learner_status text;
  learner_role text;
begin
  select school_id, status into activity_school, activity_status
    from public.learning_activities where id = new.activity_id;
  select school_id, status, role into learner_school, learner_status, learner_role
    from public.profiles where id = new.learner_id;

  if activity_school is distinct from new.school_id
     or activity_status <> 'PUBLISHED'
     or learner_school is distinct from new.school_id
     or learner_status <> 'ACTIVE'
     or learner_role not in ('STUDENT','STUDENT_FREE') then
    raise exception 'Completion must reference a published activity and an active learner in the same school.';
  end if;
  return new;
end;
$$;

drop trigger if exists learning_completion_integrity on public.learning_activity_completions;
create trigger learning_completion_integrity
before insert or update on public.learning_activity_completions
for each row execute function public.validate_learning_completion();

create or replace function public.validate_learning_discussion_parent()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  parent_school uuid;
  author_school uuid;
  author_status text;
  author_platform_role text;
begin
  select school_id, status, platform_role into author_school, author_status, author_platform_role
    from public.profiles where id = new.author_id;

  if not found or author_status is distinct from 'ACTIVE' or not (
       author_platform_role = 'MASTER_SUPER_ADMIN'
       or author_school is not distinct from new.school_id
     ) then
    raise exception 'Discussion author must be active in the same school.';
  end if;

  if new.parent_id is not null then
    select school_id into parent_school
      from public.learning_discussion_posts where id = new.parent_id;
    if parent_school is distinct from new.school_id then
      raise exception 'Discussion replies must remain within the same school.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists learning_discussion_parent_integrity on public.learning_discussion_posts;
create trigger learning_discussion_parent_integrity
before insert or update on public.learning_discussion_posts
for each row execute function public.validate_learning_discussion_parent();

grant select,insert,update,delete on public.learning_activities to authenticated;
grant select,insert,update,delete on public.learning_activity_submissions to authenticated;
grant select,insert,delete on public.learning_activity_completions to authenticated;
grant select,insert,update,delete on public.learning_discussion_posts to authenticated;
grant select,insert,update,delete on public.learning_calendar_events to authenticated;
