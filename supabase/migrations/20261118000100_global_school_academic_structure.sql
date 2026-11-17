-- Global, institution-aware academic structure.
-- Existing curriculum records are preserved and initially classified as SECONDARY
-- because the legacy LMS exposed them as a shared secondary-school catalogue.
-- Existing schools are deliberately UNCLASSIFIED until the Master Super Admin
-- confirms their actual nature; this prevents showing the wrong curriculum.
begin;

alter table public.schools
  add column if not exists school_nature text not null default 'UNCLASSIFIED';

alter table public.schools
  drop constraint if exists schools_school_nature_check;

alter table public.schools
  add constraint schools_school_nature_check
  check (school_nature in ('PRIMARY','SECONDARY','COLLEGE','UNIVERSITY','UNCLASSIFIED'));

alter table public.education_levels
  add column if not exists school_nature text not null default 'SECONDARY';

alter table public.education_levels
  drop constraint if exists education_levels_school_nature_check;

alter table public.education_levels
  add constraint education_levels_school_nature_check
  check (school_nature in ('PRIMARY','SECONDARY','COLLEGE','UNIVERSITY'));

-- Explicitly classify the legacy shared curriculum without deleting or renaming it.
update public.education_levels
set school_nature = 'SECONDARY'
where school_nature is null or school_nature = '';

create index if not exists education_levels_school_nature_name_idx
  on public.education_levels (school_nature, name);

create index if not exists schools_school_nature_idx
  on public.schools (school_nature);

comment on column public.schools.school_nature is
  'Institution nature selected and controlled by the Master Super Admin: PRIMARY, SECONDARY, COLLEGE, UNIVERSITY, or UNCLASSIFIED.';
comment on column public.education_levels.school_nature is
  'Global academic catalogue scope. Levels, classes and subjects beneath a level inherit this institution nature.';

commit;
