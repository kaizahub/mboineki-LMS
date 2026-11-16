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
  and exists(select 1 from public.learning_activities a where a.id=activity_id and a.school_id=school_id and a.status='PUBLISHED')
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

grant select,insert,update,delete on public.learning_activities to authenticated;
grant select,insert,update,delete on public.learning_activity_submissions to authenticated;
grant select,insert,delete on public.learning_activity_completions to authenticated;
grant select,insert,update,delete on public.learning_discussion_posts to authenticated;
grant select,insert,update,delete on public.learning_calendar_events to authenticated;
