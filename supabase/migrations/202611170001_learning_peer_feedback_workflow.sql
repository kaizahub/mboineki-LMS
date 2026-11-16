-- Mboineki LMS: open, learner-selected peer feedback.
-- Repairs the malformed initial migration and keeps the workflow additive.

create table if not exists public.learning_peer_review_assignments (
 id uuid primary key default gen_random_uuid(),
 activity_id uuid not null references public.learning_activities(id) on delete cascade,
 school_id uuid not null references public.schools(id) on delete cascade,
 reviewer_id uuid not null references public.profiles(id) on delete cascade,
 submission_id uuid not null references public.learning_activity_submissions(id) on delete cascade,
 reviewee_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(activity_id,reviewer_id,submission_id),
 check(reviewer_id<>reviewee_id)
);

create table if not exists public.learning_peer_feedback (
 id uuid primary key default gen_random_uuid(),
 activity_id uuid not null references public.learning_activities(id) on delete cascade,
 school_id uuid not null references public.schools(id) on delete cascade,
 submission_id uuid not null references public.learning_activity_submissions(id) on delete cascade,
 assignment_id uuid references public.learning_peer_review_assignments(id) on delete set null,
 reviewer_id uuid not null references public.profiles(id) on delete cascade,
 feedback_type text not null check(feedback_type in ('PEER','TUTOR')),
 body text not null check(length(trim(body)) between 20 and 5000),
 created_at timestamptz not null default now()
);

-- Migrate safely if the earlier draft of this migration was partially applied.
alter table public.learning_peer_feedback alter column assignment_id drop not null;
do $$
declare c record;
begin
 for c in
  select conname from pg_constraint
  where conrelid='public.learning_peer_feedback'::regclass
    and contype='c'
    and pg_get_constraintdef(oid) ilike '%assignment_id%'
 loop
  execute format('alter table public.learning_peer_feedback drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.learning_peer_feedback
 drop constraint if exists learning_peer_feedback_assignment_type_check;
alter table public.learning_peer_feedback
 add constraint learning_peer_feedback_assignment_type_check
 check ((feedback_type='PEER') or (feedback_type='TUTOR' and assignment_id is null));

drop index if exists public.learning_peer_feedback_assignment_unique;
create unique index if not exists learning_peer_feedback_one_peer_per_submission
 on public.learning_peer_feedback(activity_id,submission_id,reviewer_id)
 where feedback_type='PEER';
create index if not exists learning_peer_feedback_submission_idx
 on public.learning_peer_feedback(school_id,submission_id,feedback_type,created_at);

create table if not exists public.learning_peer_review_allowances (
 id uuid primary key default gen_random_uuid(),
 activity_id uuid not null references public.learning_activities(id) on delete cascade,
 school_id uuid not null references public.schools(id) on delete cascade,
 learner_id uuid not null references public.profiles(id) on delete cascade,
 allowed_until timestamptz not null,
 reason text not null check(length(trim(reason)) between 5 and 1000),
 granted_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 unique(activity_id,learner_id)
);
create index if not exists learning_peer_allowance_lookup
 on public.learning_peer_review_allowances(activity_id,learner_id,allowed_until);

alter table public.learning_peer_review_assignments enable row level security;
alter table public.learning_peer_feedback enable row level security;
alter table public.learning_peer_review_allowances enable row level security;

drop policy if exists learning_peer_assignments_read on public.learning_peer_review_assignments;
create policy learning_peer_assignments_read on public.learning_peer_review_assignments
 for select to authenticated using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_peer_review_assignments.school_id
    and p.status='ACTIVE' and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
 );

drop policy if exists learning_peer_feedback_read on public.learning_peer_feedback;
create policy learning_peer_feedback_read on public.learning_peer_feedback
 for select to authenticated using (
  reviewer_id=auth.uid()
  or exists(select 1 from public.learning_activity_submissions s
    where s.id=learning_peer_feedback.submission_id and s.learner_id=auth.uid())
  or exists(
    select 1 from public.profiles me
    join public.learning_activity_submissions own on own.learner_id=me.id
      and own.activity_id=learning_peer_feedback.activity_id
    where me.id=auth.uid() and me.status='ACTIVE'
      and me.role in ('STUDENT','STUDENT_FREE')
      and own.status in ('SUBMITTED','GRADED')
  )
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid()
    and p.school_id=learning_peer_feedback.school_id and p.status='ACTIVE'
    and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
 );

drop policy if exists learning_peer_feedback_insert on public.learning_peer_feedback;
create policy learning_peer_feedback_insert on public.learning_peer_feedback
 for insert to authenticated with check (
  reviewer_id=auth.uid()
  and exists(select 1 from public.learning_activities a
    where a.id=learning_peer_feedback.activity_id and a.school_id=learning_peer_feedback.school_id
      and a.status='PUBLISHED' and coalesce((a.settings->>'peer_review_enabled')::boolean,false))
  and exists(select 1 from public.learning_activity_submissions target
    where target.id=learning_peer_feedback.submission_id
      and target.activity_id=learning_peer_feedback.activity_id
      and target.school_id=learning_peer_feedback.school_id
      and target.status in ('SUBMITTED','GRADED')
      and (learning_peer_feedback.feedback_type='TUTOR' or target.learner_id<>auth.uid()))
  and (
   feedback_type='TUTOR'
   or exists(select 1 from public.learning_activities a
     where a.id=learning_peer_feedback.activity_id
       and (nullif(a.settings->>'peer_review_opens_at','') is null
         or now()>=(a.settings->>'peer_review_opens_at')::timestamptz)
       and (nullif(a.settings->>'peer_review_closes_at','') is null
         or now()<=(a.settings->>'peer_review_closes_at')::timestamptz
           + make_interval(mins=>greatest(0,coalesce(nullif(a.settings->>'peer_review_grace_minutes','')::integer,0)))
         or exists(select 1 from public.learning_peer_review_allowances x
           where x.activity_id=a.id and x.learner_id=auth.uid() and x.allowed_until>=now()))
   )
  )
  and (
   (feedback_type='PEER' and exists(
     select 1 from public.profiles p
     join public.learning_activity_submissions own on own.learner_id=p.id
       and own.activity_id=learning_peer_feedback.activity_id
       and own.school_id=learning_peer_feedback.school_id
     where p.id=auth.uid() and p.status='ACTIVE'
       and p.school_id=learning_peer_feedback.school_id
       and p.role in ('STUDENT','STUDENT_FREE')
       and own.status in ('SUBMITTED','GRADED')
   ))
   or
   (feedback_type='TUTOR' and assignment_id is null and exists(
     select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
       and (p.platform_role='MASTER_SUPER_ADMIN'
         or (p.school_id=learning_peer_feedback.school_id
           and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR')))
   ))
  )
 );

drop policy if exists learning_peer_allowances_admin_read on public.learning_peer_review_allowances;
create policy learning_peer_allowances_admin_read on public.learning_peer_review_allowances
 for select to authenticated using (
  learner_id=auth.uid()
  or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
  or exists(select 1 from public.profiles p where p.id=auth.uid()
    and p.school_id=learning_peer_review_allowances.school_id and p.status='ACTIVE'
    and p.platform_role='SCHOOL_ADMIN')
 );

-- A learner sees no classmates' work until their own submission exists.
-- Returns all eligible classmates' submissions; the learner chooses whom to review.
create or replace function public.get_learning_peer_review_targets(p_activity_id uuid)
returns table(
 submission_id uuid,
 activity_id uuid,
 response_text text,
 submitted_at timestamptz,
 peer_comment_count bigint,
 tutor_comment_count bigint
)
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
 v_school uuid;
 v_role text;
 v_settings jsonb;
 v_own_submission uuid;
 v_open timestamptz;
 v_close timestamptz;
 v_grace integer;
 v_allowed boolean;
begin
 select p.school_id,p.role into v_school,v_role
 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE';
 if not found or v_role not in ('STUDENT','STUDENT_FREE') then
  raise exception 'Active learners only.';
 end if;

 select a.settings into v_settings
 from public.learning_activities a
 where a.id=p_activity_id and a.school_id=v_school
   and a.status='PUBLISHED'
   and coalesce((a.settings->>'peer_review_enabled')::boolean,false);
 if not found then raise exception 'Peer review is not enabled for this activity.'; end if;

 select s.id into v_own_submission
 from public.learning_activity_submissions s
 where s.activity_id=p_activity_id and s.school_id=v_school
   and s.learner_id=auth.uid() and s.status in ('SUBMITTED','GRADED')
 order by s.submitted_at desc limit 1;
 if v_own_submission is null then
  raise exception 'Submit your own work before viewing classmates submissions.';
 end if;

 v_open := nullif(v_settings->>'peer_review_opens_at','')::timestamptz;
 v_close := nullif(v_settings->>'peer_review_closes_at','')::timestamptz;
 v_grace := greatest(0,coalesce(nullif(v_settings->>'peer_review_grace_minutes','')::integer,0));
 select exists(select 1 from public.learning_peer_review_allowances x
   where x.activity_id=p_activity_id and x.learner_id=auth.uid()
     and x.allowed_until>=now()) into v_allowed;
 if v_open is not null and now()<v_open then raise exception 'Peer review has not opened yet.'; end if;
 if v_close is not null and now()>v_close + make_interval(mins=>v_grace) and not v_allowed then
  raise exception 'The peer-review period has closed. Contact your school administrator if you need an allowance.';
 end if;

 return query
 select s.id,s.activity_id,coalesce(s.response_text,''),s.submitted_at,
   count(f.id) filter(where f.feedback_type='PEER')::bigint,
   count(f.id) filter(where f.feedback_type='TUTOR')::bigint
 from public.learning_activity_submissions s
 left join public.learning_peer_feedback f on f.submission_id=s.id
 where s.activity_id=p_activity_id and s.school_id=v_school
   and s.learner_id<>auth.uid() and s.status in ('SUBMITTED','GRADED')
 group by s.id,s.activity_id,s.response_text,s.submitted_at
 order by s.submitted_at;
end $$;
revoke all on function public.get_learning_peer_review_targets(uuid) from public;
grant execute on function public.get_learning_peer_review_targets(uuid) to authenticated;

-- School administrators and the Master Super Admin can grant documented,
-- learner-specific extensions. Tutors cannot grant allowances.
create or replace function public.grant_learning_peer_review_allowance(
 p_activity_id uuid,p_learner_id uuid,p_allowed_until timestamptz,p_reason text
) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_school uuid; v_id uuid;
begin
 select school_id into v_school from public.learning_activities where id=p_activity_id;
 if v_school is null then raise exception 'Activity not found.'; end if;
 if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
   and (p.platform_role='MASTER_SUPER_ADMIN'
     or (p.platform_role='SCHOOL_ADMIN' and p.school_id=v_school))) then
  raise exception 'Only the Master Super Admin or this school administrator can grant allowances.';
 end if;
 if not exists(select 1 from public.profiles p where p.id=p_learner_id
   and p.school_id=v_school and p.status='ACTIVE' and p.role in ('STUDENT','STUDENT_FREE')) then
  raise exception 'The selected learner is not active in this school.';
 end if;
 if p_allowed_until<=now() then raise exception 'Allowance must end in the future.'; end if;
 if length(trim(coalesce(p_reason,'')))<5 then raise exception 'Provide a reason for the allowance.'; end if;
 insert into public.learning_peer_review_allowances(activity_id,school_id,learner_id,allowed_until,reason,granted_by)
 values(p_activity_id,v_school,p_learner_id,p_allowed_until,trim(p_reason),auth.uid())
 on conflict(activity_id,learner_id) do update
 set allowed_until=excluded.allowed_until,reason=excluded.reason,granted_by=excluded.granted_by,created_at=now()
 returning id into v_id;
 return v_id;
end $$;
revoke all on function public.grant_learning_peer_review_allowance(uuid,uuid,timestamptz,text) from public;
grant execute on function public.grant_learning_peer_review_allowance(uuid,uuid,timestamptz,text) to authenticated;

create or replace function public.enforce_learning_peer_review_before_grade()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_settings jsonb;
 v_peer_required integer;
 v_tutor_required integer;
 v_peer_count integer;
 v_tutor_count integer;
begin
 if new.status='GRADED' and old.status is distinct from 'GRADED' then
  select a.settings into v_settings from public.learning_activities a
  where a.id=new.activity_id and a.school_id=new.school_id;
  if coalesce((v_settings->>'peer_review_enabled')::boolean,false) then
   v_peer_required:=greatest(0,coalesce(nullif(v_settings->>'peer_review_min_reviews','')::integer,2));
   v_tutor_required:=greatest(0,coalesce(nullif(v_settings->>'peer_review_min_tutor_comments','')::integer,2));
   select count(distinct reviewer_id) into v_peer_count from public.learning_peer_feedback
    where submission_id=new.id and feedback_type='PEER';
   select count(*) into v_tutor_count from public.learning_peer_feedback
    where submission_id=new.id and feedback_type='TUTOR';
   if v_peer_count<v_peer_required then
    raise exception 'This submission needs feedback from % different classmates; it currently has %.',
      v_peer_required,v_peer_count;
   end if;
   if v_tutor_count<v_tutor_required then
    raise exception 'This submission needs % tutor comments; it currently has %.',
      v_tutor_required,v_tutor_count;
   end if;
  end if;
 end if;
 return new;
end $$;
drop trigger if exists learning_peer_review_before_grade on public.learning_activity_submissions;
create trigger learning_peer_review_before_grade
 before update of status on public.learning_activity_submissions
 for each row execute function public.enforce_learning_peer_review_before_grade();

grant select,insert on public.learning_peer_feedback to authenticated;
grant select on public.learning_peer_review_allowances to authenticated;

-- Only the Master Super Admin or the relevant School Admin may configure
-- peer-review terms, dates, grace periods and thresholds on an activity.
create or replace function public.guard_learning_peer_review_settings()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_actor record;
 v_old jsonb;
 v_new jsonb;
begin
 if tg_op='INSERT' then
  v_old:='{}'::jsonb;
 else
  v_old:=coalesce(old.settings,'{}'::jsonb);
 end if;
 v_new:=coalesce(new.settings,'{}'::jsonb);
 if (v_old->'peer_review_enabled') is distinct from (v_new->'peer_review_enabled')
    or (v_old->'peer_review_term') is distinct from (v_new->'peer_review_term')
    or (v_old->'peer_review_opens_at') is distinct from (v_new->'peer_review_opens_at')
    or (v_old->'peer_review_closes_at') is distinct from (v_new->'peer_review_closes_at')
    or (v_old->'peer_review_grace_minutes') is distinct from (v_new->'peer_review_grace_minutes')
    or (v_old->'peer_review_min_reviews') is distinct from (v_new->'peer_review_min_reviews')
    or (v_old->'peer_review_min_tutor_comments') is distinct from (v_new->'peer_review_min_tutor_comments') then
  select p.platform_role,p.school_id,p.status into v_actor
  from public.profiles p where p.id=auth.uid();
  if not found or v_actor.status<>'ACTIVE'
     or not (v_actor.platform_role='MASTER_SUPER_ADMIN'
       or (v_actor.platform_role='SCHOOL_ADMIN' and v_actor.school_id=new.school_id)) then
   raise exception 'Only the Master Super Admin or this school administrator may configure peer-review settings.';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists learning_peer_review_settings_guard on public.learning_activities;
create trigger learning_peer_review_settings_guard
 before insert or update of settings on public.learning_activities
 for each row execute function public.guard_learning_peer_review_settings();

