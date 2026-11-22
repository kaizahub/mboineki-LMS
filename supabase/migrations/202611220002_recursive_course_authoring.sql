-- Recursive course authoring for Mboineki LMS. Additive tenant-scoped course content.
create table if not exists public.course_content_nodes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  parent_id uuid references public.course_content_nodes(id) on delete cascade,
  node_type text not null check (node_type in ('MODULE','TOPIC','SUBTOPIC','LESSON','NOTES','VIDEO','FILE','LINK','ASSIGNMENT','QUIZ','ASSESSMENT')),
  title text not null check (length(trim(title)) between 1 and 240),
  description text not null default '',
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content)='object'),
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists course_content_nodes_course_tree_idx on public.course_content_nodes(school_id,subject_id,parent_id,sort_order,created_at);
create index if not exists course_content_nodes_subject_idx on public.course_content_nodes(school_id,subject_id,is_published);

create or replace function public.course_content_nodes_validate()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare actor_school uuid; actor_role text; actor_status text; parent_school uuid; parent_subject uuid; parent_published boolean; walk_id uuid; published_descendant boolean;
begin
  select school_id,platform_role,status into actor_school,actor_role,actor_status from public.profiles where id=auth.uid();
  if coalesce(upper(actor_status),'ACTIVE') <> 'ACTIVE' then raise exception 'Your account is not active.'; end if;
  if actor_role <> 'MASTER_SUPER_ADMIN' then
    if actor_school is null or actor_school <> new.school_id then raise exception 'You may only create course content in your assigned school.'; end if;
  end if;
  if new.parent_id is not null then
    select school_id,subject_id,is_published into parent_school,parent_subject,parent_published
      from public.course_content_nodes where id=new.parent_id;
    if parent_school is null or parent_school <> new.school_id or parent_subject <> new.subject_id then
      raise exception 'Parent content must belong to the same school and course.';
    end if;
    if new.parent_id=new.id then raise exception 'A content node cannot be its own parent.'; end if;
    if new.is_published and not coalesce(parent_published,false) then
      raise exception 'Publish the parent item before publishing its child.';
    end if;
    walk_id:=new.parent_id;
    while walk_id is not null loop
      if walk_id=new.id then raise exception 'Moving this item would create a circular course structure.'; end if;
      select parent_id into walk_id from public.course_content_nodes where id=walk_id;
    end loop;
  end if;
  if tg_op='UPDATE' and not new.is_published then
    with recursive descendants as (
      select id from public.course_content_nodes where parent_id=new.id
      union all
      select n.id from public.course_content_nodes n join descendants d on n.parent_id=d.id
    )
    select exists(select 1 from public.course_content_nodes n join descendants d on d.id=n.id where n.is_published)
      into published_descendant;
    if coalesce(published_descendant,false) then
      raise exception 'Unpublish nested content before unpublishing this parent.';
    end if;
  end if;
  new.updated_at=now(); return new;
end; $$;
drop trigger if exists course_content_nodes_validate_trigger on public.course_content_nodes;
create trigger course_content_nodes_validate_trigger before insert or update on public.course_content_nodes for each row execute function public.course_content_nodes_validate();

alter table public.course_content_nodes enable row level security;
grant select,insert,update,delete on public.course_content_nodes to authenticated;
drop policy if exists course_content_nodes_read on public.course_content_nodes;
create policy course_content_nodes_read on public.course_content_nodes for select to authenticated using (
  public.is_master_super_admin() or (
    school_id=public.current_user_school_id() and public.is_active_school_member() and (
      exists(select 1 from public.profiles p where p.id=auth.uid() and (p.platform_role='SCHOOL_ADMIN' or p.role in ('ADMIN','TUTOR')))
      or (is_published=true and exists(select 1 from public.academic_learner_subjects r where r.school_id=course_content_nodes.school_id and r.subject_id=course_content_nodes.subject_id and r.learner_id=auth.uid()))
    )
  )
);
drop policy if exists course_content_nodes_insert on public.course_content_nodes;
create policy course_content_nodes_insert on public.course_content_nodes for insert to authenticated with check (
  created_by=auth.uid() and updated_by=auth.uid() and (
    public.is_master_super_admin() or (school_id=public.current_user_school_id() and public.is_active_school_member()
      and exists(select 1 from public.profiles p where p.id=auth.uid() and (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN'))))
  )
);
drop policy if exists course_content_nodes_update on public.course_content_nodes;
create policy course_content_nodes_update on public.course_content_nodes for update to authenticated using (
  public.is_master_super_admin() or (school_id=public.current_user_school_id() and public.is_active_school_member()
    and exists(select 1 from public.profiles p where p.id=auth.uid() and (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN'))))
) with check (
  updated_by=auth.uid() and (public.is_master_super_admin() or (school_id=public.current_user_school_id() and public.is_active_school_member()
    and exists(select 1 from public.profiles p where p.id=auth.uid() and (p.platform_role='SCHOOL_ADMIN' or p.role in ('TUTOR','ADMIN')))))
);
drop policy if exists course_content_nodes_delete on public.course_content_nodes;
create policy course_content_nodes_delete on public.course_content_nodes for delete to authenticated using (
  public.is_master_super_admin() or (school_id=public.current_user_school_id() and public.is_active_school_member()
    and exists(select 1 from public.profiles p where p.id=auth.uid() and (p.platform_role='SCHOOL_ADMIN' or p.role='ADMIN')))
);

NOTIFY pgrst, 'reload schema';
