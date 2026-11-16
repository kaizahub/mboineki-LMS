-- Additive structured peer feedback and tutor review workflow.
create table if not exists public.learning_peer_review_assignments (
 id uuid primary key default gen_random_uuid(),
 activity_id uuid not null references public.learning_activities(id) on delete cascade,
 school_id uuid not null references public.schools(id) on delete cascade,
 reviewer_id uuid not null references public.profiles(id) on delete cascade,
 submission_id uuid not null references public.learning_activity_submissions(id) on delete cascade,
 reviewee_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(activity_id,reviewer_id,submission_id), check(reviewer_id<>reviewee_id)
);
create table if not exists public.learning_peer_feedback (
 id uuid primary key default gen_random_uuid(),
 activity_id uuid not null references public.learning_activities(id) on delete cascade,
 school_id uuid not null references public.schools(id) on delete cascade,
 submission_id uuid not null references public.learning_activity_submissions(id) on delete cascade,
 assignment_id uuid references public.learning_peer_review_assignments(id) on delete cascade,
 reviewer_id uuid not null references public.profiles(id) on delete cascade,
 feedback_type text not null check(feedback_type in ('PEER','TUTOR')),
 body text not null check(length(trim(body)) between 20 and 5000),
 created_at timestamptz not null default now(),
 check((feedback_type='PEER' and assignment_id is not null) or (feedback_type='TUTOR' and assignment_id is null))
);
create unique index if not exists learning_peer_feedback_assignment_unique on public.learning_peer_feedback(assignment_id) where assignment_id is not null;
create index if not exists learning_peer_feedback_submission_idx on public.learning_peer_feedback(school_id,submission_id,feedback_type);
alter table public.learning_peer_review_assignments enable row level security;
alter table public.learning_peer_feedback enable row level security;

drop policy if exists learning_peer_assignments_read on public.learning_peer_review_assignments;
create policy learning_peer_assignments_read on public.learning_peer_review_assignments for select to authenticated using (
 reviewer_id=auth.uid()
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_peer_review_assignments.school_id and p.status='ACTIVE' and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);
drop policy if exists learning_peer_feedback_read on public.learning_peer_feedback;
create policy learning_peer_feedback_read on public.learning_peer_feedback for select to authenticated using (
 reviewer_id=auth.uid()
 or exists(select 1 from public.learning_activity_submissions s where s.id=submission_id and s.learner_id=auth.uid())
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.platform_role='MASTER_SUPER_ADMIN')
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=learning_peer_feedback.school_id and p.status='ACTIVE' and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))
);
drop policy if exists learning_peer_feedback_insert on public.learning_peer_feedback;
create policy learning_peer_feedback_insert on public.learning_peer_feedback for insert to authenticated with check (
 reviewer_id=auth.uid()
 and exists(select 1 from public.learning_activities a where a.id=learning_peer_feedback.activity_id and a.school_id=learning_peer_feedback.school_id and coalesce(a.settings->>'peer_review_enabled','false')='true')
 and exists(select 1 from public.learning_activity_submissions s where s.id=learning_peer_feedback.submission_id and s.activity_id=learning_peer_feedback.activity_id and s.school_id=learning_peer_feedback.school_id and (feedback_type='TUTOR' or s.learner_id<>auth.uid()))
 and (
  (feedback_type='PEER' and exists(select 1 from public.learning_peer_review_assignments x join public.profiles p on p.id=auth.uid()
    where x.id=assignment_id and x.activity_id=learning_peer_feedback.activity_id and x.school_id=learning_peer_feedback.school_id
      and x.reviewer_id=auth.uid() and x.submission_id=learning_peer_feedback.submission_id and p.status='ACTIVE' and p.school_id=learning_peer_feedback.school_id and p.role in ('STUDENT','STUDENT_FREE')))
  or
  (feedback_type='TUTOR' and assignment_id is null and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
    and (p.platform_role='MASTER_SUPER_ADMIN' or (p.school_id=learning_peer_feedback.school_id and (p.platform_role='SCHOOL_ADMIN' or p.role='TUTOR'))))
 )
);

-- Returns only two assigned classmates' written work, never grades, rubrics, identities or other submissions.
create or replace function public.get_learning_peer_review_targets(p_activity_id uuid)
returns table(assignment_id uuid,submission_id uuid,activity_id uuid,response_text text,submitted_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_school uuid; v_role text;
begin
 select school_id,role into v_school,v_role from public.profiles where id=auth.uid() and status='ACTIVE';
 if not found or v_role not in ('STUDENT','STUDENT_FREE') then raise exception 'Active learners only.'; end if;
 if not exists(select 1 from public.learning_activities a where a.id=p_activity_id and a.school_id=v_school and a.status='PUBLISHED' and coalesce(a.settings->>'peer_review_enabled','false')='true') then
  raise exception 'Peer review is not enabled for this activity.';
 end if;
 with ranked as (
  select s.id,s.learner_id,s.submitted_at,row_number() over(order by s.submitted_at,s.learner_id) rn,count(*) over() total
  from public.learning_activity_submissions s where s.activity_id=p_activity_id and s.school_id=v_school
 ), choices as (
  select me.learner_id reviewer_id,t.id submission_id,t.learner_id reviewee_id,
   row_number() over(partition by me.learner_id order by mod((t.rn-me.rn+me.total)::integer,me.total::integer)) choice_no
  from ranked me join ranked t on t.learner_id<>me.learner_id
 )
 insert into public.learning_peer_review_assignments(activity_id,school_id,reviewer_id,submission_id,reviewee_id)
 select p_activity_id,v_school,c.reviewer_id,c.submission_id,c.reviewee_id from choices c where c.choice_no<=2
 on conflict(activity_id,reviewer_id,submission_id) do nothing;
 return query select x.id,s.id,s.activity_id,s.response_text,s.submitted_at
 from public.learning_peer_review_assignments x join public.learning_activity_submissions s on s.id=x.submission_id
 where x.activity_id=p_activity_id and x.school_id=v_school and x.reviewer_id=auth.uid() order by s.submitted_at;
end $$;
revoke all on function public.get_learning_peer_review_targets(uuid) from public;
grant execute on function public.get_learning_peer_review_targets(uuid) to authenticated;

create or replace function public.enforce_learning_peer_review_before_grade()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare peer_count integer; tutor_count integer; required boolean;
begin
 if new.status='GRADED' and old.status is distinct from 'GRADED' then
  select coalesce((settings->>'peer_review_enabled')::boolean,false) into required from public.learning_activities where id=new.activity_id and school_id=new.school_id;
  if required then
   select count(distinct reviewer_id) into peer_count from public.learning_peer_feedback where submission_id=new.id and feedback_type='PEER';
   select count(*) into tutor_count from public.learning_peer_feedback where submission_id=new.id and feedback_type='TUTOR';
   if peer_count<2 then raise exception 'At least two different learners must provide peer feedback before grading.'; end if;
   if tutor_count<2 then raise exception 'The tutor must provide at least two feedback comments before grading.'; end if;
  end if;
 end if;
 return new;
end $$;
drop trigger if exists learning_peer_review_before_grade on public.learning_activity_submissions;
create trigger learning_peer_review_before_grade before update of status on public.learning_activity_submissions
for each row execute function public.enforce_learning_peer_review_before_grade();
grant select,insert on public.learning_peer_review_assignments to authenticated;
grant select,insert on public.learning_peer_feedback to authenticated;
