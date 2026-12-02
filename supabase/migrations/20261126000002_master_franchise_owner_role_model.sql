-- Step 2 of role model repair:
-- 1. Migrate existing master-scoped memberships from 'franchise_owner' to 'master_franchise_owner'
-- 2. Enforce strict role-to-organization scope constraints on public.memberships
-- 3. Update all helper functions, RLS policies, and read-model RPCs to use 'master_franchise_owner'
-- 4. Add central_users_directory() for Central Admin invitation & account status visibility

-- ─── 1. Migrate existing master-scoped memberships ──────────────────────────

update public.memberships
set role = 'master_franchise_owner'
where role = 'franchise_owner'
  and master_franchise_id is not null;

-- ─── 2. Strict role-to-organization scope constraint ─────────────────────────

alter table public.memberships
  drop constraint if exists memberships_organization_scope_check;

alter table public.memberships
  add constraint memberships_organization_scope_check check (
    num_nonnulls(school_id, master_franchise_id, franchise_id) <= 1
    and (
      (role in ('central_super_admin', 'central_ops_admin')
        and master_franchise_id is null
        and franchise_id is null)
      or
      (role = 'master_franchise_owner'
        and master_franchise_id is not null
        and franchise_id is null
        and school_id is null)
      or
      (role = 'franchise_owner'
        and master_franchise_id is null
        and num_nonnulls(franchise_id, school_id) = 1)
      or
      (role not in ('central_super_admin', 'central_ops_admin', 'master_franchise_owner', 'franchise_owner')
        and school_id is not null
        and master_franchise_id is null
        and franchise_id is null)
    )
  ) not valid;

-- ─── 3. Master Franchise & Network Helpers ──────────────────────────────────

create or replace function public.is_master_owner(_master_franchise_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.role = 'master_franchise_owner'
      and m.master_franchise_id = _master_franchise_id
  )
$$;

create or replace function public.is_master_owner_of_franchise(_franchise_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.franchises f
    join public.memberships m
      on m.master_franchise_id = f.master_franchise_id
     and m.user_id = auth.uid()
     and m.role = 'master_franchise_owner'
    where f.id = _franchise_id
  )
$$;

create or replace function public.is_master_owner_of_school(_school_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.schools s
    join public.franchises f on f.id = s.franchise_id
    join public.memberships m
      on m.master_franchise_id = f.master_franchise_id
     and m.user_id = auth.uid()
     and m.role = 'master_franchise_owner'
    where s.id = _school_id
  )
$$;

create or replace function public.can_access_master_franchise(_master_franchise_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_central_role() or exists (
    select 1 from public.memberships m
    where m.master_franchise_id = _master_franchise_id
      and m.user_id = auth.uid()
      and m.role = 'master_franchise_owner'
  )
$$;

create or replace function public.can_read_franchise_dashboard(_franchise_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_central_role() or exists (
    select 1
    from public.franchises f
    join public.memberships m on m.user_id = auth.uid()
    where f.id = _franchise_id
      and (
        (m.role = 'franchise_owner' and m.franchise_id = f.id)
        or (m.role = 'master_franchise_owner' and m.master_franchise_id = f.master_franchise_id)
      )
  );
$$;

create or replace function public.franchise_dashboard_scope(_franchise_id uuid)
returns table (
  id uuid,
  name text,
  status text,
  master_status text
)
language sql stable security definer set search_path = public
as $$
  select f.id, f.name, f.status, mf.status
  from public.franchises f
  join public.master_franchises mf on mf.id = f.master_franchise_id
  where f.id = _franchise_id
    and (
      public.has_central_role()
      or exists (
        select 1 from public.memberships m
        where m.user_id = auth.uid()
          and (
            (m.role = 'franchise_owner' and m.franchise_id = f.id)
            or (m.role = 'master_franchise_owner' and m.master_franchise_id = f.master_franchise_id)
          )
      )
    );
$$;

-- ─── 4. Update RLS Policies ─────────────────────────────────────────────────

drop policy if exists "network leaders view assigned memberships" on public.memberships;
create policy "network leaders view assigned memberships"
on public.memberships for select to authenticated
using (
  public.has_central_role()
  or (
    role in ('master_franchise_owner', 'franchise_owner', 'school_principal')
    and (
      (master_franchise_id is not null and public.can_access_master_franchise(master_franchise_id))
      or (franchise_id is not null and public.can_access_franchise(franchise_id))
      or (school_id is not null and public.can_access_school_network(school_id))
    )
  )
  or (
    school_id is not null
    and public.has_school_role(school_id, array['school_principal'::public.app_role])
  )
);

drop policy if exists "network leaders view assigned profiles" on public.profiles;
create policy "network leaders view assigned profiles"
on public.profiles for select to authenticated
using (
  public.has_central_role()
  or profiles.user_id = auth.uid()
  or exists (
    select 1
    from public.memberships m
    where m.user_id = profiles.user_id
      and (
        (m.school_id is not null and public.has_school_role(m.school_id, array['school_principal'::public.app_role]))
        or (
          m.role in ('master_franchise_owner', 'franchise_owner', 'school_principal')
          and (
            (m.master_franchise_id is not null and public.can_access_master_franchise(m.master_franchise_id))
            or (m.franchise_id is not null and public.can_access_franchise(m.franchise_id))
            or (m.school_id is not null and public.can_access_school_network(m.school_id))
          )
        )
        or (
          m.role in ('teacher', 'admissions_staff', 'accountant', 'transport_manager')
          and m.school_id is not null
          and public.is_franchise_owner_of_school(m.school_id)
        )
      )
  )
);

drop policy if exists "master owners read default academic year" on public.network_settings;
create policy "master owners read default academic year"
on public.network_settings for select to authenticated
using (
  setting_key = 'default_academic_year'
  and exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.role = 'master_franchise_owner'
      and m.master_franchise_id is not null
  )
);

-- ─── 5. Central Admin Users & Invitation Status Directory ───────────────────

create or replace function public.central_users_directory()
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  invited_at timestamptz,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz
)
language sql stable security definer set search_path = public, auth
as $$
  select
    u.id as user_id,
    coalesce(u.email::text, '') as email,
    coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), '') as full_name,
    coalesce(p.phone, u.raw_user_meta_data->>'phone', '') as phone,
    u.invited_at,
    u.email_confirmed_at,
    u.last_sign_in_at,
    u.created_at
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where public.has_central_role()
  order by u.created_at desc;
$$;

revoke all on function public.central_users_directory() from public;
grant execute on function public.central_users_directory() to authenticated;
