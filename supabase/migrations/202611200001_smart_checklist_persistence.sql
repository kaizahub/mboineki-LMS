-- Smart Checklist Studio persistence (initial owner-scoped release).
-- School/tenant sharing policies will be added only after aligning with the LMS's
-- canonical tenant membership schema. Until then, records are private to their creator.
create table if not exists public.checklist_definitions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  subject text not null default '',
  class_name text not null default '',
  source_filename text not null default '',
  definition jsonb not null default '{}'::jsonb check (jsonb_typeof(definition) = 'object'),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists checklist_definitions_owner_updated_idx
  on public.checklist_definitions(owner_id, updated_at desc);

create table if not exists public.checklist_learner_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  definition_id uuid references public.checklist_definitions(id) on delete set null,
  definition_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(definition_snapshot) = 'object'),
  learner_name text not null check (length(trim(learner_name)) > 0),
  learner_identifier text not null default '',
  class_name text not null default '',
  subject text not null default '',
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  completed_count integer not null default 0 check (completed_count >= 0),
  total_count integer not null default 0 check (total_count >= 0),
  completion_percent integer not null default 0 check (completion_percent between 0 and 100),
  recorded_at timestamptz not null default now()
);

create index if not exists checklist_learner_records_owner_date_idx
  on public.checklist_learner_records(owner_id, recorded_at desc);
create index if not exists checklist_learner_records_definition_idx
  on public.checklist_learner_records(definition_id);

alter table public.checklist_definitions enable row level security;
alter table public.checklist_learner_records enable row level security;

drop policy if exists checklist_definitions_owner_select on public.checklist_definitions;
create policy checklist_definitions_owner_select
  on public.checklist_definitions for select to authenticated
  using (owner_id = auth.uid());
drop policy if exists checklist_definitions_owner_insert on public.checklist_definitions;
create policy checklist_definitions_owner_insert
  on public.checklist_definitions for insert to authenticated
  with check (owner_id = auth.uid());
drop policy if exists checklist_definitions_owner_update on public.checklist_definitions;
create policy checklist_definitions_owner_update
  on public.checklist_definitions for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists checklist_definitions_owner_delete on public.checklist_definitions;
create policy checklist_definitions_owner_delete
  on public.checklist_definitions for delete to authenticated
  using (owner_id = auth.uid());

drop policy if exists checklist_records_owner_select on public.checklist_learner_records;
create policy checklist_records_owner_select
  on public.checklist_learner_records for select to authenticated
  using (owner_id = auth.uid());
drop policy if exists checklist_records_owner_insert on public.checklist_learner_records;
create policy checklist_records_owner_insert
  on public.checklist_learner_records for insert to authenticated
  with check (owner_id = auth.uid());
drop policy if exists checklist_records_owner_update on public.checklist_learner_records;
create policy checklist_records_owner_update
  on public.checklist_learner_records for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists checklist_records_owner_delete on public.checklist_learner_records;
create policy checklist_records_owner_delete
  on public.checklist_learner_records for delete to authenticated
  using (owner_id = auth.uid());

grant select, insert, update, delete on public.checklist_definitions to authenticated;
grant select, insert, update, delete on public.checklist_learner_records to authenticated;
