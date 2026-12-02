-- Preschool Redesign Migration:
-- 1. Age groups & classroom capacity/schedule
-- 2. Child emergency/medical fields & authorized pickup persons
-- 3. Check-in/check-out & pickup handover fields on attendance_records + historical edit protection
-- 4. Curriculum & Activity Plans + Activity Completions
-- 5. Daily Care Logs (meals, nap, toileting, mood — all optional)
-- 6. Child Development Observations & Milestones
-- 7. Safety & Incident Reports (strictly protected from general parent/unauthorized reads)
-- 8. Parent Daily Updates (draft -> pending_approval -> published) & Consent Records
-- 9. Preschool Principal Overview RPC

-- ─── 1. Age Groups & Classroom Extensions ───────────────────────────────────

create table if not exists public.age_groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  min_months int not null default 18 check (min_months >= 0),
  max_months int not null default 72 check (max_months >= min_months),
  description text not null default '',
  sort_order int not null default 1,
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

alter table public.classes
  add column if not exists age_group_id uuid references public.age_groups(id) on delete set null,
  add column if not exists capacity int not null default 20 check (capacity > 0),
  add column if not exists schedule_summary text not null default '';

alter table public.students
  add column if not exists emergency_contact_name text not null default '',
  add column if not exists emergency_contact_phone text not null default '',
  add column if not exists allergies text not null default '',
  add column if not exists medical_notes text not null default '';

alter table public.admission_enquiries drop constraint if exists admission_enquiries_stage_check;
alter table public.admission_enquiries
  add constraint admission_enquiries_stage_check
  check (stage in ('new', 'contacted', 'visit_scheduled', 'applied', 'waitlisted', 'enrolled', 'lost'));

-- ─── 2. Authorized Pickups & Attendance Check-in/out ────────────────────────

create table if not exists public.authorized_pickups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  full_name text not null,
  relationship text not null default 'Parent',
  phone text not null default '',
  id_type text not null default '',
  id_last4 text not null default '',
  is_emergency_contact boolean not null default false,
  is_active boolean not null default true,
  notes text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.attendance_records
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz,
  add column if not exists pickup_person_id uuid references public.authorized_pickups(id) on delete set null,
  add column if not exists pickup_person_name text not null default '',
  add column if not exists pickup_verified boolean not null default false,
  add column if not exists pickup_notes text not null default '';

-- Prevent teachers from silently overwriting historical attendance (att_date < current_date)
create or replace function public.guard_historical_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.att_date < current_date and not public.is_school_leadership(old.school_id) then
    raise exception 'Historical attendance records can only be corrected by school leadership.' using errcode = '42501';
  end if;

  if old.att_date < current_date and public.is_school_leadership(old.school_id) then
    insert into public.central_admin_audit_logs (actor_user_id, action, entity_table, entity_id, details)
    values (
      auth.uid(),
      'correct_historical_attendance',
      'attendance_records',
      old.id,
      jsonb_build_object(
        'school_id', old.school_id,
        'student_id', old.student_id,
        'att_date', old.att_date,
        'previous_status', old.status,
        'new_status', new.status
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function public.guard_historical_attendance() from public;
drop trigger if exists attendance_guard_historical_trg on public.attendance_records;
create trigger attendance_guard_historical_trg
before update on public.attendance_records
for each row execute function public.guard_historical_attendance();

-- ─── 3. Curriculum & Activity Plans + Completions ───────────────────────────

create table if not exists public.activity_plans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  age_group_id uuid references public.age_groups(id) on delete set null,
  title text not null,
  domain text not null default 'language' check (
    domain in ('language', 'numeracy', 'motor', 'social_emotional', 'creativity', 'independence', 'stories_rhymes', 'music_movement')
  ),
  plan_date date not null default current_date,
  scheduled_time text not null default '',
  description text not null default '',
  materials text not null default '',
  status text not null default 'published' check (status in ('draft', 'published', 'completed')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_completions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  activity_plan_id uuid not null references public.activity_plans(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  completed_by uuid default auth.uid(),
  completed_at timestamptz not null default now(),
  observation_notes text not null default '',
  needs_followup boolean not null default false,
  media_url text not null default '',
  created_at timestamptz not null default now(),
  unique (activity_plan_id, class_id)
);

-- ─── 4. Daily Care Logs ─────────────────────────────────────────────────────

create table if not exists public.daily_care_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  log_date date not null default current_date,
  meals_notes text not null default '',
  nap_notes text not null default '',
  toileting_notes text not null default '',
  mood text not null default '',
  care_summary text not null default '',
  logged_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, log_date)
);

-- ─── 5. Child Development Observations & Milestones ─────────────────────────

create table if not exists public.child_observations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  domain text not null default 'language' check (
    domain in ('language', 'cognitive_numeracy', 'motor', 'social', 'emotional', 'creativity', 'independence')
  ),
  milestone_title text not null,
  observation_date date not null default current_date,
  progress_level text not null default 'developing' check (progress_level in ('emerging', 'developing', 'proficient')),
  teacher_notes text not null default '',
  parent_summary text not null default '',
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed', 'published')),
  observed_by uuid default auth.uid(),
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── 6. Safety & Incident Reports ───────────────────────────────────────────

create table if not exists public.incident_reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  class_id uuid references public.classes(id) on delete set null,
  occurred_at timestamptz not null default now(),
  severity text not null default 'minor' check (severity in ('minor', 'moderate', 'serious')),
  title text not null,
  description text not null,
  first_aid_given text not null default '',
  parent_notified boolean not null default false,
  parent_notified_at timestamptz,
  followup_action text not null default '',
  status text not null default 'open' check (status in ('open', 'investigating', 'resolved')),
  internal_notes text not null default '',
  reported_by uuid default auth.uid(),
  resolved_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── 7. Parent Daily Updates & Consents ─────────────────────────────────────

create table if not exists public.parent_daily_updates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  update_date date not null default current_date,
  summary_text text not null,
  highlights text not null default '',
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'published')),
  drafted_by uuid default auth.uid(),
  approved_by uuid,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, update_date)
);

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  consent_type text not null default 'photo_media' check (consent_type in ('photo_media', 'field_trip', 'medical_emergency', 'pickup_policy')),
  title text not null,
  granted boolean not null default false,
  parent_user_id uuid,
  signed_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ─── 8. Indexes ─────────────────────────────────────────────────────────────

create index if not exists age_groups_school_idx on public.age_groups(school_id);
create index if not exists authorized_pickups_student_idx on public.authorized_pickups(student_id);
create index if not exists activity_plans_school_date_idx on public.activity_plans(school_id, plan_date desc);
create index if not exists activity_completions_plan_idx on public.activity_completions(activity_plan_id);
create index if not exists daily_care_logs_school_date_idx on public.daily_care_logs(school_id, log_date desc);
create index if not exists child_observations_student_idx on public.child_observations(student_id, observation_date desc);
create index if not exists incident_reports_school_status_idx on public.incident_reports(school_id, status, occurred_at desc);
create index if not exists parent_daily_updates_school_date_idx on public.parent_daily_updates(school_id, update_date desc);
create index if not exists consent_records_student_idx on public.consent_records(student_id);

-- ─── 9. Grants & RLS ────────────────────────────────────────────────────────

grant select, insert, update, delete on
  public.age_groups,
  public.authorized_pickups,
  public.activity_plans,
  public.activity_completions,
  public.daily_care_logs,
  public.child_observations,
  public.incident_reports,
  public.parent_daily_updates,
  public.consent_records
to authenticated;

grant all on
  public.age_groups,
  public.authorized_pickups,
  public.activity_plans,
  public.activity_completions,
  public.daily_care_logs,
  public.child_observations,
  public.incident_reports,
  public.parent_daily_updates,
  public.consent_records
to service_role;

alter table public.age_groups enable row level security;
alter table public.authorized_pickups enable row level security;
alter table public.activity_plans enable row level security;
alter table public.activity_completions enable row level security;
alter table public.daily_care_logs enable row level security;
alter table public.child_observations enable row level security;
alter table public.incident_reports enable row level security;
alter table public.parent_daily_updates enable row level security;
alter table public.consent_records enable row level security;

-- Age groups
create policy "school members read age groups"
on public.age_groups for select to authenticated
using (public.has_central_role() or public.is_school_member(school_id));

create policy "leadership manages age groups"
on public.age_groups for all to authenticated
using (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)))
with check (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)));

-- Authorized pickups
create policy "authorized staff and parents read pickups"
on public.authorized_pickups for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or exists (
    select 1 from public.students s
    where s.id = authorized_pickups.student_id and public.can_access_class(s.class_id, s.school_id)
  )
  or exists (
    select 1 from public.parent_student_links psl
    where psl.student_id = authorized_pickups.student_id and psl.parent_user_id = auth.uid()
  )
);

create policy "leadership manages pickups"
on public.authorized_pickups for all to authenticated
using (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)))
with check (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)));

-- Activity plans
create policy "authorized members read activity plans"
on public.activity_plans for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or (status in ('published', 'completed') and (class_id is null or public.can_access_class(class_id, school_id)) and public.is_school_member(school_id))
);

create policy "leadership manages activity plans"
on public.activity_plans for all to authenticated
using (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)))
with check (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)));

-- Activity completions
create policy "authorized members read activity completions"
on public.activity_completions for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or public.can_access_class(class_id, school_id)
);

create policy "teachers and leadership record activity completions"
on public.activity_completions for all to authenticated
using (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
);

-- Daily care logs
create policy "authorized members and parents read daily care logs"
on public.daily_care_logs for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or public.can_access_class(class_id, school_id)
  or exists (
    select 1 from public.parent_student_links psl
    where psl.student_id = daily_care_logs.student_id and psl.parent_user_id = auth.uid()
  )
);

create policy "teachers and leadership manage daily care logs"
on public.daily_care_logs for all to authenticated
using (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
);

-- Child observations (parents see ONLY published)
create policy "authorized members and parents read observations"
on public.child_observations for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or public.can_access_class(class_id, school_id)
  or (
    review_status = 'published'
    and exists (
      select 1 from public.parent_student_links psl
      where psl.student_id = child_observations.student_id and psl.parent_user_id = auth.uid()
    )
  )
);

create policy "teachers and leadership manage observations"
on public.child_observations for all to authenticated
using (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
);

-- Incident reports (NEVER exposed to parents or unrelated teachers)
create policy "leadership and assigned teachers read incidents"
on public.incident_reports for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or (reported_by = auth.uid() and public.is_school_member(school_id))
  or (class_id is not null and public.can_access_class(class_id, school_id))
);

create policy "teachers and leadership create incidents"
on public.incident_reports for insert to authenticated
with check (
  public.has_central_role()
  or (
    public.school_is_writable(school_id)
    and (
      public.is_school_leadership(school_id)
      or (class_id is not null and public.can_access_class(class_id, school_id))
    )
  )
);

create policy "leadership updates incidents"
on public.incident_reports for update to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

-- Parent daily updates (parents see ONLY published)
create policy "authorized members and parents read daily updates"
on public.parent_daily_updates for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or public.can_access_class(class_id, school_id)
  or (
    status = 'published'
    and exists (
      select 1 from public.parent_student_links psl
      where psl.student_id = parent_daily_updates.student_id and psl.parent_user_id = auth.uid()
    )
  )
);

create policy "teachers and leadership manage daily updates"
on public.parent_daily_updates for all to authenticated
using (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or ((public.is_school_leadership(school_id) or public.can_access_class(class_id, school_id)) and public.school_is_writable(school_id))
);

-- Consent records
create policy "authorized members and parents read consents"
on public.consent_records for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or exists (
    select 1 from public.students s
    where s.id = consent_records.student_id and public.can_access_class(s.class_id, s.school_id)
  )
  or exists (
    select 1 from public.parent_student_links psl
    where psl.student_id = consent_records.student_id and psl.parent_user_id = auth.uid()
  )
);

create policy "leadership manages consents"
on public.consent_records for all to authenticated
using (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)))
with check (public.has_central_role() or (public.is_school_leadership(school_id) and public.school_is_writable(school_id)));

-- ─── 10. Preschool Principal Overview RPC ───────────────────────────────────

create or replace function public.preschool_principal_overview(_school_id uuid)
returns table (
  enrolled_children bigint,
  present_today bigint,
  absent_or_late_today bigint,
  total_teachers bigint,
  admissions_enquiries bigint,
  outstanding_fees_inr numeric,
  activities_total_today bigint,
  activities_completed_today bigint,
  pending_parent_requests bigint,
  open_incidents bigint,
  pending_parent_updates bigint,
  pending_leaves bigint
)
language sql stable security definer set search_path = public
as $$
  select
    (select count(*) from public.students st where st.school_id = _school_id and st.status = 'active'),
    (select count(*) from public.attendance_records ar where ar.school_id = _school_id and ar.att_date = current_date and ar.status = 'present'),
    (select count(*) from public.attendance_records ar where ar.school_id = _school_id and ar.att_date = current_date and ar.status in ('absent', 'late')),
    (select count(distinct m.user_id) from public.memberships m where m.school_id = _school_id and m.role = 'teacher'),
    (select count(*) from public.admission_enquiries ae where ae.school_id = _school_id and ae.stage not in ('enrolled', 'lost')),
    (select coalesce(sum(fi.amount_inr), 0) from public.fee_invoices fi where fi.school_id = _school_id and fi.status in ('pending', 'overdue')),
    (select count(*) from public.activity_plans ap where ap.school_id = _school_id and ap.plan_date = current_date and ap.status in ('published', 'completed')),
    (select count(*) from public.activity_completions ac join public.activity_plans ap on ap.id = ac.activity_plan_id where ap.school_id = _school_id and ap.plan_date = current_date),
    (select count(*) from public.parent_requests pr where pr.school_id = _school_id and pr.status in ('open', 'in_review')),
    (select count(*) from public.incident_reports ir where ir.school_id = _school_id and ir.status in ('open', 'investigating')),
    (select count(*) from public.parent_daily_updates pdu where pdu.school_id = _school_id and pdu.status = 'pending_approval'),
    (select count(*) from public.leave_requests lr where lr.school_id = _school_id and lr.status = 'pending')
  where public.has_central_role() or public.is_school_leadership(_school_id);
$$;

revoke all on function public.preschool_principal_overview(uuid) from public;
grant execute on function public.preschool_principal_overview(uuid) to authenticated;

notify pgrst, 'reload schema';
