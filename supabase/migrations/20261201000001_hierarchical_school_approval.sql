-- Hierarchical School Request Approval:
-- 1. Track whether a franchise was created by a Master Franchise (created_by_master)
-- 2. Track schools.approval_stage ('master' | 'central' | 'completed')
-- 3. Master Franchise Owners can approve/decline school requests for franchises they created
-- 4. Central Admin handles school requests for franchises created by Central Admin (and can override)
-- 5. Reload PostgREST schema cache

alter table public.franchises
  add column if not exists created_by uuid default auth.uid(),
  add column if not exists created_by_master boolean not null default false;

alter table public.schools
  add column if not exists approval_stage text not null default 'central'
  check (approval_stage in ('master', 'central', 'completed'));

create or replace function public.set_franchise_creator_flags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is null then
    new.created_by := auth.uid();
  end if;
  if not public.has_central_role()
     and new.master_franchise_id is not null
     and public.is_master_owner(new.master_franchise_id) then
    new.created_by_master := true;
  end if;
  return new;
end;
$$;

revoke all on function public.set_franchise_creator_flags() from public;

drop trigger if exists franchises_set_creator_flags on public.franchises;
create trigger franchises_set_creator_flags
before insert on public.franchises
for each row execute function public.set_franchise_creator_flags();

create or replace function public.set_school_approval_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created_by_master boolean := false;
begin
  if new.status = 'active' then
    new.approval_stage := 'completed';
    return new;
  end if;

  if new.status = 'onboarding' and new.franchise_id is not null then
    select f.created_by_master into v_created_by_master
    from public.franchises f
    where f.id = new.franchise_id;

    if coalesce(v_created_by_master, false) then
      new.approval_stage := 'master';
    else
      new.approval_stage := 'central';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.set_school_approval_stage() from public;

drop trigger if exists schools_set_approval_stage on public.schools;
create trigger schools_set_approval_stage
before insert on public.schools
for each row execute function public.set_school_approval_stage();

-- Update existing active schools to 'completed'
update public.schools set approval_stage = 'completed' where status = 'active' and approval_stage <> 'completed';

-- Master Franchise Owner decision RPC for schools under franchises created by that Master
create or replace function public.master_decide_school_onboarding(
  _school_id uuid,
  _status text,
  _decline_reason text default ''
)
returns public.schools
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school public.schools;
  v_franchise public.franchises;
  v_master public.master_franchises;
  v_updated public.schools;
begin
  select * into v_school from public.schools where id = _school_id;
  if not found then
    raise exception 'School request not found' using errcode = 'P0002';
  end if;

  if v_school.franchise_id is null then
    raise exception 'School is not linked to a franchise' using errcode = '22023';
  end if;

  select * into v_franchise from public.franchises where id = v_school.franchise_id;
  select * into v_master from public.master_franchises where id = v_franchise.master_franchise_id;

  if not public.is_master_owner(v_franchise.master_franchise_id) then
    raise exception 'Forbidden: only the assigned Master Franchise Owner may review this school request' using errcode = '42501';
  end if;

  if v_master.status <> 'active' or v_franchise.status <> 'active' then
    raise exception 'Master franchise and franchise must be active to approve or decline requests' using errcode = '42501';
  end if;

  if v_school.status <> 'onboarding' or v_school.approval_stage <> 'master' then
    raise exception 'This school request is not awaiting Master Franchise approval' using errcode = '22023';
  end if;

  if _status not in ('active', 'rejected') then
    raise exception 'Invalid decision status' using errcode = '22023';
  end if;

  update public.schools
  set
    status = _status,
    approval_stage = case when _status = 'active' then 'completed' else approval_stage end,
    decline_reason = case
      when _status = 'rejected' then coalesce(btrim(_decline_reason), '')
      else ''
    end
  where id = _school_id
  returning * into v_updated;

  insert into public.central_admin_audit_logs (actor_user_id, action, entity_table, entity_id, details)
  values (
    auth.uid(),
    'master_decide_school_onboarding',
    'schools',
    _school_id,
    jsonb_strip_nulls(jsonb_build_object(
      'school_id', _school_id,
      'franchise_id', v_updated.franchise_id,
      'status', _status,
      'decline_reason', nullif(v_updated.decline_reason, '')
    ))
  );

  return v_updated;
end;
$$;

revoke all on function public.master_decide_school_onboarding(uuid, text, text) from public;
grant execute on function public.master_decide_school_onboarding(uuid, text, text) to authenticated;

-- Update central_decide_school_onboarding to mark approval_stage = 'completed' on activation
create or replace function public.central_decide_school_onboarding(
  _school_id uuid,
  _status text,
  _decline_reason text default ''
)
returns public.schools
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.schools;
begin
  if not public.has_central_role() then
    raise exception 'Forbidden: central admin access required' using errcode = '42501';
  end if;

  if _status not in ('active', 'rejected') then
    raise exception 'Invalid onboarding decision status' using errcode = '22023';
  end if;

  update public.schools
  set
    status = _status,
    approval_stage = case when _status = 'active' then 'completed' else approval_stage end,
    decline_reason = case
      when _status = 'rejected' then coalesce(btrim(_decline_reason), '')
      else ''
    end
  where id = _school_id
  returning * into v_row;

  if not found then
    raise exception 'School not found' using errcode = 'P0002';
  end if;

  return v_row;
end;
$$;

-- Update resubmit_school_request so resubmitted schools route back to their upper role ('master' or 'central')
create or replace function public.resubmit_school_request(
  _school_id uuid,
  _name text,
  _city text,
  _state text,
  _address text,
  _academic_year text
)
returns public.schools
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school public.schools;
  v_updated public.schools;
  v_created_by_master boolean := false;
begin
  select * into v_school from public.schools where id = _school_id;
  if not found then
    raise exception 'School request not found' using errcode = 'P0002';
  end if;

  if v_school.franchise_id is null or not public.is_franchise_owner(v_school.franchise_id) then
    raise exception 'Forbidden: only this franchise owner may resubmit this school request' using errcode = '42501';
  end if;

  if not public.franchise_is_open(v_school.franchise_id) then
    raise exception 'Franchise workspace is read-only (suspended or inactive)' using errcode = '42501';
  end if;

  if v_school.status <> 'rejected' then
    raise exception 'Only declined school requests can be resubmitted' using errcode = '22023';
  end if;

  if coalesce(nullif(btrim(_name), ''), '') = '' then
    raise exception 'School name is required' using errcode = '22023';
  end if;

  select f.created_by_master into v_created_by_master
  from public.franchises f
  where f.id = v_school.franchise_id;

  update public.schools
  set
    name = btrim(_name),
    city = coalesce(btrim(_city), city),
    state = coalesce(btrim(_state), state),
    address = coalesce(btrim(_address), address),
    academic_year = coalesce(nullif(btrim(_academic_year), ''), academic_year),
    status = 'onboarding',
    approval_stage = case when coalesce(v_created_by_master, false) then 'master' else 'central' end,
    decline_reason = ''
  where id = _school_id
  returning * into v_updated;

  insert into public.central_admin_audit_logs (actor_user_id, action, entity_table, entity_id, details)
  values (
    auth.uid(),
    'resubmit_school_request',
    'schools',
    _school_id,
    jsonb_build_object(
      'school_id', _school_id,
      'franchise_id', v_updated.franchise_id,
      'name', v_updated.name,
      'approval_stage', v_updated.approval_stage
    )
  );

  return v_updated;
end;
$$;

-- Expose approval_stage in master_schools_list (drop & recreate because return columns changed)
drop function if exists public.master_schools_list(uuid);
create function public.master_schools_list(_master_franchise_id uuid)
returns table (
  school_id uuid,
  school_code text,
  school_name text,
  city text,
  state text,
  academic_year text,
  school_status text,
  approval_stage text,
  decline_reason text,
  franchise_id uuid,
  franchise_name text,
  franchise_status text,
  student_count bigint,
  teacher_count bigint,
  principal_count bigint,
  principal_names text,
  attendance_today_count bigint,
  attendance_today_present bigint
)
language sql stable security definer set search_path = public
as $$
  select
    s.id as school_id,
    s.code as school_code,
    s.name as school_name,
    s.city,
    s.state,
    s.academic_year,
    s.status as school_status,
    s.approval_stage,
    s.decline_reason,
    f.id as franchise_id,
    f.name as franchise_name,
    f.status as franchise_status,
    (select count(*) from public.students st where st.school_id = s.id and st.status = 'active') as student_count,
    (select count(distinct m.user_id) from public.memberships m where m.school_id = s.id and m.role = 'teacher') as teacher_count,
    (select count(distinct m.user_id) from public.memberships m where m.school_id = s.id and m.role = 'school_principal') as principal_count,
    (select string_agg(distinct p.full_name, ', ' order by p.full_name)
       from public.memberships m join public.profiles p on p.user_id = m.user_id
       where m.school_id = s.id and m.role = 'school_principal') as principal_names,
    (select count(*) from public.attendance_records ar where ar.school_id = s.id and ar.att_date = current_date) as attendance_today_count,
    (select count(*) from public.attendance_records ar where ar.school_id = s.id and ar.att_date = current_date and ar.status = 'present') as attendance_today_present
  from public.schools s
  join public.franchises f on f.id = s.franchise_id
  where f.master_franchise_id = _master_franchise_id
    and public.can_access_master_franchise(_master_franchise_id)
  order by s.created_at desc, s.name;
$$;

revoke all on function public.master_schools_list(uuid) from public;
grant execute on function public.master_schools_list(uuid) to authenticated;

-- Update franchise_needs_attention to indicate whether pending school awaits Master or Central Admin
create or replace function public.franchise_needs_attention(_franchise_id uuid)
returns table (
  kind text,
  school_id uuid,
  school_name text,
  detail text,
  since timestamptz
)
language sql stable security definer set search_path = public
as $$
  with sc as (
    select s.* from public.schools s where s.franchise_id = _franchise_id
  )
  select
    'school_pending_approval'::text as kind,
    s.id as school_id,
    s.name as school_name,
    case
      when s.approval_stage = 'master' then 'Waiting for Master Franchise approval'
      else 'Waiting for Central Admin onboarding approval'
    end as detail,
    s.created_at as since
  from sc s
  where s.status = 'onboarding'
    and public.can_read_franchise_dashboard(_franchise_id)

  union all

  select
    'school_declined'::text,
    s.id,
    s.name,
    case
      when nullif(btrim(s.decline_reason), '') is not null then 'Declined: ' || s.decline_reason
      else 'Request declined — edit and resubmit'
    end,
    s.created_at
  from sc s
  where s.status = 'rejected'
    and public.can_read_franchise_dashboard(_franchise_id)

  union all

  select
    'school_without_principal'::text,
    s.id,
    s.name,
    'Active school has no assigned principal'::text,
    s.created_at
  from sc s
  where s.status = 'active'
    and not exists (
      select 1 from public.memberships m
      where m.school_id = s.id and m.role = 'school_principal'
    )
    and public.can_read_franchise_dashboard(_franchise_id)

  union all

  select
    'school_no_attendance_3_days'::text,
    s.id,
    s.name,
    'No attendance recorded in the last 3 days'::text,
    coalesce(
      (select max(ar.created_at) from public.attendance_records ar where ar.school_id = s.id),
      s.created_at
    )
  from sc s
  where s.status = 'active'
    and exists (select 1 from public.students st where st.school_id = s.id and st.status = 'active')
    and not exists (
      select 1 from public.attendance_records ar
      where ar.school_id = s.id and ar.att_date >= current_date - 2
    )
    and public.can_read_franchise_dashboard(_franchise_id)

  union all

  select
    'school_no_students'::text,
    s.id,
    s.name,
    'Active school has no enrolled active students yet'::text,
    s.created_at
  from sc s
  where s.status = 'active'
    and not exists (select 1 from public.students st where st.school_id = s.id and st.status = 'active')
    and public.can_read_franchise_dashboard(_franchise_id)

  order by since desc, school_name;
$$;

-- Reload PostgREST schema cache so newly added RPCs are immediately visible
notify pgrst, 'reload schema';
