-- Mboineki LMS learner submission workspace: draft/edit/discard/withdraw/resubmit.
-- Existing records, grades, feedback and attachments are preserved.

-- Auto-mark only formal submissions; drafts remain ungraded. A resubmission
-- triggers auto-marking again, while retaining the educator's manual workflow.
drop trigger if exists learning_submission_auto_grade on public.learning_activity_submissions;
drop trigger if exists z_learning_submission_auto_grade on public.learning_activity_submissions;
create trigger z_learning_submission_auto_grade before insert on public.learning_activity_submissions
for each row when (new.status='SUBMITTED') execute function public.auto_grade_learning_submission();
drop trigger if exists learning_submission_auto_grade_resubmit on public.learning_activity_submissions;
create trigger learning_submission_auto_grade_resubmit before update of status on public.learning_activity_submissions
for each row when (new.status='SUBMITTED' and old.status is distinct from 'SUBMITTED')
execute function public.auto_grade_learning_submission();

-- Learner self-service update policy. Existing staff policy remains in place.
drop policy if exists learning_submission_learner_edit on public.learning_activity_submissions;
create policy learning_submission_learner_edit on public.learning_activity_submissions for update to authenticated
using (learner_id=auth.uid() and status in ('DRAFT','RETURNED')
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
  and p.school_id=learning_activity_submissions.school_id and p.role in ('STUDENT','STUDENT_FREE')))
with check (learner_id=auth.uid() and status in ('DRAFT','SUBMITTED')
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
  and p.school_id=learning_activity_submissions.school_id and p.role in ('STUDENT','STUDENT_FREE'))
 and exists(select 1 from public.learning_activities a where a.id=learning_activity_submissions.activity_id
  and a.school_id=learning_activity_submissions.school_id and a.status='PUBLISHED'
  and (a.due_at is null or now()<=a.due_at)));

drop policy if exists learning_submission_learner_discard_draft on public.learning_activity_submissions;
create policy learning_submission_learner_discard_draft on public.learning_activity_submissions for delete to authenticated
using (learner_id=auth.uid() and status in ('DRAFT','RETURNED')
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
  and p.school_id=learning_activity_submissions.school_id and p.role in ('STUDENT','STUDENT_FREE')));

-- Learner status transitions. Submitted work is immutable except controlled
-- withdrawal (SUBMITTED -> DRAFT) before the deadline; edits happen while draft.
create or replace function public.protect_learning_submission_answers()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare is_learner boolean; due timestamptz;
begin
 if auth.uid() is null then return new; end if;
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
  and p.school_id=old.school_id and p.role in ('STUDENT','STUDENT_FREE')
  and p.platform_role is distinct from 'MASTER_SUPER_ADMIN') into is_learner;
 if not is_learner then return new; end if;
 if old.learner_id<>auth.uid() then raise exception 'You may only edit your own submission.'; end if;
 if old.status in ('SUBMITTED','GRADED') then
  if old.status<>'SUBMITTED' or new.status<>'DRAFT'
   or new.response_text is distinct from old.response_text or new.response_data is distinct from old.response_data
   or new.attachment_path is distinct from old.attachment_path or new.grade is distinct from old.grade
   or new.feedback is distinct from old.feedback or new.rubric_scores is distinct from old.rubric_scores
   or new.auto_graded is distinct from old.auto_graded or new.graded_by is distinct from old.graded_by
   or new.graded_at is distinct from old.graded_at
  then raise exception 'Submitted or graded work is protected; withdraw only before the deadline to edit.'; end if;
 elsif old.status in ('DRAFT','RETURNED') then
  if new.status not in ('DRAFT','SUBMITTED') then raise exception 'Drafts can only be saved or submitted.'; end if;
  if new.grade is distinct from old.grade or new.feedback is distinct from old.feedback
   or new.rubric_scores is distinct from old.rubric_scores or new.auto_graded is distinct from old.auto_graded
   or new.graded_by is distinct from old.graded_by or new.graded_at is distinct from old.graded_at
  then raise exception 'Learners cannot change grades or educator feedback.'; end if;
 else raise exception 'This submission is locked.'; end if;
 select due_at into due from public.learning_activities where id=new.activity_id and school_id=new.school_id and status='PUBLISHED';
 if not found then raise exception 'Activity is no longer open for submission.'; end if;
 if due is not null and now()>due then raise exception 'The deadline has passed.'; end if;
 return new;
end $$;

-- Learners may insert only their own drafts/submissions, without forged grading.
-- This guard is alphabetically first, so automatic marking occurs afterwards.
create or replace function public.guard_learning_submission_insert()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare is_learner boolean; due timestamptz;
begin
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'
  and p.school_id=new.school_id and p.role in ('STUDENT','STUDENT_FREE')
  and p.platform_role is distinct from 'MASTER_SUPER_ADMIN') into is_learner;
 if is_learner then
  if new.learner_id<>auth.uid() or new.status not in ('DRAFT','SUBMITTED')
   or new.grade is not null or new.feedback<>'' or new.rubric_scores<>'{}'::jsonb
   or new.auto_graded or new.graded_by is not null or new.graded_at is not null
  then raise exception 'Learners can create only their own draft/submission without grading fields.'; end if;
  select due_at into due from public.learning_activities where id=new.activity_id and school_id=new.school_id and status='PUBLISHED';
  if not found then raise exception 'Activity is not published.'; end if;
  if due is not null and now()>due then raise exception 'The deadline has passed.'; end if;
 end if;
 return new;
end $$;
drop trigger if exists learning_submission_insert_guard on public.learning_activity_submissions;
drop trigger if exists a_learning_submission_insert_guard on public.learning_activity_submissions;
create trigger a_learning_submission_insert_guard before insert on public.learning_activity_submissions
for each row execute function public.guard_learning_submission_insert();

notify pgrst, 'reload schema';
