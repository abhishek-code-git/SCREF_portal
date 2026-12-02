-- Master Franchise, Central Admin, and Hierarchy Synchronization Fixes
-- 1. Set schools.created_by default to auth.uid() so valid franchise/master school requests never fail with NULL created_by
-- 2. Fix master_franchise_overview & master_franchise_franchise_stats to count active students only
-- 3. Add SECURITY DEFINER read models for Master Schools, Master Team, and Central Network Reports
--    (eliminates 1000-row truncation and ensures suspended/inactive networks remain readable in read-only mode)
-- 4. Add central_decide_school_onboarding RPC to record decline_reason atomically

alter table public.schools
  add column if not exists decline_reason text not null default '';

alter table public.schools
  alter column created_by set default auth.uid();

-- Fix master owners read default academic year policy for multi-master owners
drop policy if exists "master owners read default academic year" on public.network_settings;
create policy "master owners read default academic year"
on public.network_settings for select to authenticated
using (
  setting_key = 'default_academic_year'
  and exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.role = 'franchise_owner'
      and m.master_franchise_id is not null
  )
);

-- Fix master_franchise_overview to count active students (consistent with franchise_overview & school_overview)
create or replace function public.master_franchise_overview(_master_franchise_id uuid)
returns table (
  territory_count bigint,
  franchise_count bigint,
  active_franchise_count bigint,
  pending_franchise_count bigint,
  school_count bigint,
  active_school_count bigint,
  pending_school_count bigint,
  student_count bigint,
  teacher_count bigint,
  principal_count bigint,
  attendance_today_count bigint,
  attendance_today_present bigint,
  franchises_without_owner bigint,
  schools_without_principal bigint
)
language sql stable security definer set search_path = public
as $$
  with fr as (
    select f.* from public.franchises f where f.master_franchise_id = _master_franchise_id
  ),
  sc as (
    select s.* from public.schools s join fr on fr.id = s.franchise_id
  )
  select
    (select count(*) from public.master_franchise_territories t where t.master_franchise_id = _master_franchise_id),
    (select count(*) from fr),
    (select count(*) from fr where status = 'active'),
    (select count(*) from fr where status = 'pending'),
    (select count(*) from sc),
    (select count(*) from sc where status = 'active'),
    (select count(*) from sc where status = 'onboarding'),
    (select count(*) from public.students st where st.status = 'active' and st.school_id in (select id from sc)),
    (select count(distinct m.user_id) from public.memberships m where m.role = 'teacher' and m.school_id in (select id from sc)),
    (select count(distinct m.user_id) from public.memberships m where m.role = 'school_principal' and m.school_id in (select id from sc)),
    (select count(*) from public.attendance_records ar where ar.att_date = current_date and ar.school_id in (select id from sc)),
    (select count(*) from public.attendance_records ar where ar.att_date = current_date and ar.status = 'present' and ar.school_id in (select id from sc)),
    (select count(*) from fr where status = 'active' and not exists (
       select 1 from public.memberships m where m.role = 'franchise_owner' and m.franchise_id = fr.id)),
    (select count(*) from sc where status = 'active' and not exists (
       select 1 from public.memberships m where m.role = 'school_principal' and m.school_id = sc.id))
  where public.can_access_master_franchise(_master_franchise_id);
$$;

-- Fix master_franchise_franchise_stats to count active students only
create or replace function public.master_franchise_franchise_stats(_master_franchise_id uuid)
returns table (
  franchise_id uuid,
  franchise_name text,
  franchise_status text,
  territory text,
  created_at timestamptz,
  school_count bigint,
  active_school_count bigint,
  student_count bigint,
  teacher_count bigint,
  owner_names text,
  attendance_today_count bigint,
  attendance_today_present bigint
)
language sql stable security definer set search_path = public
as $$
  select
    f.id,
    f.name,
    f.status,
    t.territory,
    f.created_at,
    (select count(*) from public.schools s where s.franchise_id = f.id),
    (select count(*) from public.schools s where s.franchise_id = f.id and s.status = 'active'),
    (select count(*) from public.students st join public.schools s on s.id = st.school_id where s.franchise_id = f.id and st.status = 'active'),
    (select count(distinct m.user_id) from public.memberships m join public.schools s on s.id = m.school_id
       where s.franchise_id = f.id and m.role = 'teacher'),
    (select string_agg(distinct p.full_name, ', ' order by p.full_name)
       from public.memberships m join public.profiles p on p.user_id = m.user_id
       where m.role = 'franchise_owner' and m.franchise_id = f.id),
    (select count(*) from public.attendance_records ar join public.schools s on s.id = ar.school_id
       where s.franchise_id = f.id and ar.att_date = current_date),
    (select count(*) from public.attendance_records ar join public.schools s on s.id = ar.school_id
       where s.franchise_id = f.id and ar.att_date = current_date and ar.status = 'present')
  from public.franchises f
  left join public.master_franchise_territories t on t.id = f.territory_id
  where f.master_franchise_id = _master_franchise_id
    and public.can_access_master_franchise(_master_franchise_id)
  order by f.created_at desc, f.id;
$$;

-- Master Schools List (aggregates only; works for suspended/inactive networks in read-only mode)
create or replace function public.master_schools_list(_master_franchise_id uuid)
returns table (
  school_id uuid,
  school_code text,
  school_name text,
  city text,
  state text,
  academic_year text,
  school_status text,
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

-- Master Team Directory (franchise owners + school principals only; works in read-only mode)
create or replace function public.master_team_directory(_master_franchise_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  role public.app_role,
  franchise_id uuid,
  school_id uuid,
  organization_name text,
  organization_active boolean,
  full_name text,
  phone text
)
language sql stable security definer set search_path = public
as $$
  select
    m.id as membership_id,
    m.user_id,
    m.role,
    f.id as franchise_id,
    null::uuid as school_id,
    f.name as organization_name,
    (f.status = 'active' and mf.status = 'active') as organization_active,
    coalesce(nullif(btrim(p.full_name), ''), 'Name not provided') as full_name,
    coalesce(nullif(btrim(p.phone), ''), 'Phone not provided') as phone
  from public.memberships m
  join public.franchises f on f.id = m.franchise_id
  join public.master_franchises mf on mf.id = f.master_franchise_id
  left join public.profiles p on p.user_id = m.user_id
  where f.master_franchise_id = _master_franchise_id
    and m.role = 'franchise_owner'
    and public.can_access_master_franchise(_master_franchise_id)

  union all

  select
    m.id as membership_id,
    m.user_id,
    m.role,
    f.id as franchise_id,
    s.id as school_id,
    s.name as organization_name,
    (s.status = 'active' and f.status = 'active' and mf.status = 'active') as organization_active,
    coalesce(nullif(btrim(p.full_name), ''), 'Name not provided') as full_name,
    coalesce(nullif(btrim(p.phone), ''), 'Phone not provided') as phone
  from public.memberships m
  join public.schools s on s.id = m.school_id
  join public.franchises f on f.id = s.franchise_id
  join public.master_franchises mf on mf.id = f.master_franchise_id
  left join public.profiles p on p.user_id = m.user_id
  where f.master_franchise_id = _master_franchise_id
    and m.role = 'school_principal'
    and public.can_access_master_franchise(_master_franchise_id)

  order by role, organization_name, full_name;
$$;

-- Central Network Reports (aggregates per school, avoiding 1000-row client truncation)
create or replace function public.central_network_reports()
returns table (
  school_id uuid,
  school_name text,
  school_code text,
  school_status text,
  academic_year text,
  franchise_id uuid,
  franchise_name text,
  master_franchise_id uuid,
  master_franchise_name text,
  student_count bigint,
  class_count bigint,
  teacher_count bigint,
  principal_count bigint
)
language sql stable security definer set search_path = public
as $$
  select
    s.id as school_id,
    s.name as school_name,
    s.code as school_code,
    s.status as school_status,
    s.academic_year,
    f.id as franchise_id,
    f.name as franchise_name,
    mf.id as master_franchise_id,
    mf.name as master_franchise_name,
    (select count(*) from public.students st where st.school_id = s.id and st.status = 'active') as student_count,
    (select count(*) from public.classes c where c.school_id = s.id) as class_count,
    (select count(distinct m.user_id) from public.memberships m where m.school_id = s.id and m.role = 'teacher') as teacher_count,
    (select count(distinct m.user_id) from public.memberships m where m.school_id = s.id and m.role = 'school_principal') as principal_count
  from public.schools s
  left join public.franchises f on f.id = s.franchise_id
  left join public.master_franchises mf on mf.id = f.master_franchise_id
  where public.has_central_role()
  order by mf.name nulls last, f.name nulls last, s.name;
$$;

-- Central Admin onboarding decision RPC with decline_reason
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

revoke all on function public.master_franchise_overview(uuid) from public;
revoke all on function public.master_franchise_franchise_stats(uuid) from public;
revoke all on function public.master_schools_list(uuid) from public;
revoke all on function public.master_team_directory(uuid) from public;
revoke all on function public.central_network_reports() from public;
revoke all on function public.central_decide_school_onboarding(uuid, text, text) from public;

grant execute on function public.master_franchise_overview(uuid) to authenticated;
grant execute on function public.master_franchise_franchise_stats(uuid) to authenticated;
grant execute on function public.master_schools_list(uuid) to authenticated;
grant execute on function public.master_team_directory(uuid) to authenticated;
grant execute on function public.central_network_reports() to authenticated;
grant execute on function public.central_decide_school_onboarding(uuid, text, text) to authenticated;
