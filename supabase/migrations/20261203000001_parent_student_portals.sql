-- Parent/Guardian Portal & Preschool Student Portal schema, RLS, storage, and notification triggers.

-- ─── 1. Extend parent_student_links for multi-guardian & revocation ──────────
alter table public.parent_student_links
  add column if not exists is_primary boolean not null default false,
  add column if not exists status text not null default 'active' check (status in ('invited', 'active', 'revoked')),
  add column if not exists invited_email text not null default '',
  add column if not exists invited_by uuid,
  add column if not exists revoked_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists parent_links_student_status_idx
  on public.parent_student_links(student_id, status);

-- ─── 2. Security helper functions ─────────────────────────────────────────────
create or replace function public.is_active_parent_of(_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.parent_student_links psl
    where psl.student_id = _student_id
      and psl.parent_user_id = auth.uid()
      and psl.status = 'active'
  );
$$;

create or replace function public.can_access_student_portal(_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_central_role()
    or exists (
      select 1
      from public.students s
      where s.id = _student_id
        and (
          (s.user_id = auth.uid() and public.has_school_role(s.school_id, array['student']::public.app_role[]))
          or public.can_access_class(s.class_id, s.school_id)
        )
    );
$$;

grant execute on function public.is_active_parent_of(uuid) to authenticated;
grant execute on function public.can_access_student_portal(uuid) to authenticated;

-- ─── 3. Tighten existing parent policies to require status = 'active' ─────────
drop policy if exists "parents read linked students" on public.students;
create policy "parents read linked students"
on public.students for select to authenticated
using (public.is_active_parent_of(id));

drop policy if exists "parents read linked student attendance" on public.attendance_records;
create policy "parents read linked student attendance"
on public.attendance_records for select to authenticated
using (public.is_active_parent_of(student_id));

drop policy if exists "parents read linked child care logs" on public.daily_care_logs;
create policy "parents read linked child care logs"
on public.daily_care_logs for select to authenticated
using (public.is_active_parent_of(student_id));

drop policy if exists "parents read published child observations" on public.child_observations;
create policy "parents read published child observations"
on public.child_observations for select to authenticated
using (
  review_status = 'published'
  and public.is_active_parent_of(student_id)
);

drop policy if exists "parents read published daily updates" on public.parent_daily_updates;
create policy "parents read published daily updates"
on public.parent_daily_updates for select to authenticated
using (
  status = 'published'
  and public.is_active_parent_of(student_id)
);

drop policy if exists "parents read and sign consents" on public.consent_records;
create policy "parents read and sign consents"
on public.consent_records for select to authenticated
using (public.is_active_parent_of(student_id));

drop policy if exists "parents sign own consents" on public.consent_records;
create policy "parents sign own consents"
on public.consent_records for update to authenticated
using (
  public.is_active_parent_of(student_id)
  and public.school_is_writable(school_id)
)
with check (
  public.is_active_parent_of(student_id)
  and public.school_is_writable(school_id)
);

drop policy if exists "finance team and families read fee invoices" on public.fee_invoices;
create policy "finance team and families read fee invoices"
on public.fee_invoices for select to authenticated
using (
  public.has_central_role()
  or public.has_school_role(school_id, array['franchise_owner','school_principal','accountant']::public.app_role[])
  or exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid())
  or public.is_active_parent_of(student_id)
);

drop policy if exists "transport team and families read assignments" on public.student_transport_assignments;
create policy "transport team and families read assignments"
on public.student_transport_assignments for select to authenticated
using (
  public.has_central_role()
  or public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[])
  or exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid())
  or public.is_active_parent_of(student_id)
);

-- Allow active parents to read their child's classroom, age group, assigned teacher, authorized pickups, activities, and notices
drop policy if exists "parents read linked child classes" on public.classes;
create policy "parents read linked child classes"
on public.classes for select to authenticated
using (
  exists (
    select 1
    from public.students s
    join public.parent_student_links psl on psl.student_id = s.id
    where s.class_id = classes.id
      and psl.parent_user_id = auth.uid()
      and psl.status = 'active'
  )
);

drop policy if exists "parents read linked child age groups" on public.age_groups;
create policy "parents read linked child age groups"
on public.age_groups for select to authenticated
using (
  exists (
    select 1
    from public.students s
    join public.classes c on c.id = s.class_id
    join public.parent_student_links psl on psl.student_id = s.id
    where c.age_group_id = age_groups.id
      and psl.parent_user_id = auth.uid()
      and psl.status = 'active'
  )
);

drop policy if exists "parents read linked child pickups" on public.authorized_pickups;
create policy "parents read linked child pickups"
on public.authorized_pickups for select to authenticated
using (public.is_active_parent_of(student_id));

drop policy if exists "parents read linked child class teachers" on public.class_teacher_assignments;
create policy "parents read linked child class teachers"
on public.class_teacher_assignments for select to authenticated
using (
  exists (
    select 1
    from public.students s
    join public.parent_student_links psl on psl.student_id = s.id
    where s.class_id = class_teacher_assignments.class_id
      and psl.parent_user_id = auth.uid()
      and psl.status = 'active'
  )
);

drop policy if exists "parents and students read class activity plans" on public.activity_plans;
create policy "parents and students read class activity plans"
on public.activity_plans for select to authenticated
using (
  exists (
    select 1
    from public.students s
    where (s.class_id = activity_plans.class_id or activity_plans.class_id is null)
      and s.school_id = activity_plans.school_id
      and (
        public.is_active_parent_of(s.id)
        or (s.user_id = auth.uid() and public.has_school_role(s.school_id, array['student']::public.app_role[]))
      )
  )
);

drop policy if exists "parents and students read class activity completions" on public.activity_completions;
create policy "parents and students read class activity completions"
on public.activity_completions for select to authenticated
using (
  exists (
    select 1
    from public.students s
    where s.class_id = activity_completions.class_id
      and s.school_id = activity_completions.school_id
      and (
        public.is_active_parent_of(s.id)
        or (s.user_id = auth.uid() and public.has_school_role(s.school_id, array['student']::public.app_role[]))
      )
  )
);

-- ─── 4. Parent-Teacher Messages ───────────────────────────────────────────────
create table if not exists public.parent_teacher_messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  sender_user_id uuid not null default auth.uid(),
  recipient_user_id uuid,
  sender_role text not null default 'parent' check (sender_role in ('parent', 'teacher', 'school_principal', 'central_super_admin', 'central_ops_admin')),
  subject text not null default '',
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists parent_teacher_messages_student_idx
  on public.parent_teacher_messages(school_id, student_id, created_at desc);
create index if not exists parent_teacher_messages_recipient_idx
  on public.parent_teacher_messages(recipient_user_id, read_at);

alter table public.parent_teacher_messages enable row level security;
grant select, insert, update on public.parent_teacher_messages to authenticated;

create policy "authorized participants read messages"
on public.parent_teacher_messages for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or exists (
    select 1 from public.students s
    where s.id = parent_teacher_messages.student_id
      and public.can_access_class(s.class_id, s.school_id)
  )
  or (
    public.is_active_parent_of(student_id)
    and (
      sender_user_id = auth.uid()
      or recipient_user_id = auth.uid()
      or recipient_user_id is null
    )
  )
);

create policy "authorized participants send messages"
on public.parent_teacher_messages for insert to authenticated
with check (
  sender_user_id = auth.uid()
  and public.school_is_writable(school_id)
  and (
    public.has_central_role()
    or public.is_school_leadership(school_id)
    or exists (
      select 1 from public.students s
      where s.id = parent_teacher_messages.student_id
        and public.can_access_class(s.class_id, s.school_id)
    )
    or (
      public.is_active_parent_of(student_id)
      and sender_role = 'parent'
      and (
        recipient_user_id is null
        or exists (
          select 1
          from public.students s
          join public.class_teacher_assignments cta on cta.class_id = s.class_id
          where s.id = parent_teacher_messages.student_id
            and cta.teacher_user_id = parent_teacher_messages.recipient_user_id
        )
        or exists (
          select 1
          from public.memberships m
          where m.school_id = parent_teacher_messages.school_id
            and m.user_id = parent_teacher_messages.recipient_user_id
            and m.role in ('school_principal', 'franchise_owner')
        )
      )
    )
  )
);

create policy "recipients mark messages read"
on public.parent_teacher_messages for update to authenticated
using (
  public.has_central_role()
  or recipient_user_id = auth.uid()
  or public.is_school_leadership(school_id)
  or (
    public.is_active_parent_of(student_id)
    and sender_user_id <> auth.uid()
  )
)
with check (
  public.has_central_role()
  or recipient_user_id = auth.uid()
  or public.is_school_leadership(school_id)
  or (
    public.is_active_parent_of(student_id)
    and sender_user_id <> auth.uid()
  )
);

-- ─── 5. School Events & Calendar ──────────────────────────────────────────────
create table if not exists public.school_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  event_type text not null default 'event' check (event_type in ('holiday', 'ptm', 'event', 'activity_day', 'celebration', 'deadline')),
  start_date date not null,
  end_date date not null,
  start_time text not null default '',
  location text not null default '',
  description text not null default '',
  audience text not null default 'all' check (audience in ('all', 'parents', 'teachers', 'students')),
  created_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists school_events_school_date_idx
  on public.school_events(school_id, start_date);

alter table public.school_events enable row level security;
grant select, insert, update, delete on public.school_events to authenticated;

create policy "school community reads events"
on public.school_events for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or (
    public.has_school_role(school_id, array['teacher']::public.app_role[])
    and audience in ('all', 'teachers', 'parents', 'students')
  )
  or (
    audience in ('all', 'parents')
    and exists (
      select 1
      from public.students s
      join public.parent_student_links psl on psl.student_id = s.id
      where s.school_id = school_events.school_id
        and psl.parent_user_id = auth.uid()
        and psl.status = 'active'
        and (school_events.class_id is null or school_events.class_id = s.class_id)
    )
  )
  or (
    audience in ('all', 'students')
    and exists (
      select 1 from public.students s
      where s.school_id = school_events.school_id
        and s.user_id = auth.uid()
        and (school_events.class_id is null or school_events.class_id = s.class_id)
    )
  )
);

create policy "leadership manages school events"
on public.school_events for all to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

-- ─── 6. Student Documents & Private Storage ───────────────────────────────────
create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  doc_type text not null default 'admission' check (doc_type in ('admission', 'consent', 'medical', 'pickup_id', 'circular', 'progress_report', 'other')),
  storage_path text not null default '',
  file_name text not null default '',
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  parent_visible boolean not null default true,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists student_documents_student_idx
  on public.student_documents(school_id, student_id, created_at desc);

alter table public.student_documents enable row level security;
grant select, insert, delete on public.student_documents to authenticated;

create policy "authorized staff and active parents read documents"
on public.student_documents for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or exists (
    select 1 from public.students s
    where s.id = student_documents.student_id
      and public.can_access_class(s.class_id, s.school_id)
  )
  or (
    parent_visible = true
    and public.is_active_parent_of(student_id)
  )
);

create policy "staff and active parents upload documents"
on public.student_documents for insert to authenticated
with check (
  public.school_is_writable(school_id)
  and (
    public.has_central_role()
    or public.is_school_leadership(school_id)
    or (
      public.is_active_parent_of(student_id)
      and doc_type in ('admission', 'consent', 'medical', 'pickup_id', 'other')
      and uploaded_by = auth.uid()
    )
  )
);

create policy "leadership deletes documents"
on public.student_documents for delete to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,
  5242880,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- ─── 7. In-app Notifications ──────────────────────────────────────────────────
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null,
  student_id uuid references public.students(id) on delete cascade,
  category text not null default 'general' check (category in ('attendance', 'daily_report', 'message', 'announcement', 'event', 'form', 'fee', 'general')),
  title text not null,
  body text not null default '',
  link_path text not null default '/parent',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_unread_idx
  on public.notifications(user_id, read_at, created_at desc);

alter table public.notifications enable row level security;
grant select, insert, update on public.notifications to authenticated;

create policy "users read own notifications"
on public.notifications for select to authenticated
using (user_id = auth.uid() or public.has_central_role());

create policy "users mark own notifications read"
on public.notifications for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "school members insert notifications"
on public.notifications for insert to authenticated
with check (
  public.has_central_role()
  or public.is_school_member(school_id)
);

-- Notification triggers (security definer so automated notifications always persist cleanly)
create or replace function public.notify_parent_on_daily_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or coalesce(old.status, '') <> 'published') then
    insert into public.notifications (school_id, user_id, student_id, category, title, body, link_path)
    select new.school_id, psl.parent_user_id, new.student_id, 'daily_report',
           'Daily Preschool Report Published',
           left(new.summary_text, 140),
           '/parent/reports'
    from public.parent_student_links psl
    where psl.student_id = new.student_id and psl.status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_parent_daily_update on public.parent_daily_updates;
create trigger trg_notify_parent_daily_update
  after insert or update on public.parent_daily_updates
  for each row execute function public.notify_parent_on_daily_update();

create or replace function public.notify_on_parent_teacher_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.recipient_user_id is not null and new.recipient_user_id <> new.sender_user_id then
    insert into public.notifications (school_id, user_id, student_id, category, title, body, link_path)
    values (
      new.school_id,
      new.recipient_user_id,
      new.student_id,
      'message',
      case when new.sender_role = 'parent' then 'New Message from Parent' else 'New Message from School' end,
      left(new.body, 140),
      case when new.sender_role = 'parent' then '/parents' else '/parent/messages' end
    );
  elsif new.sender_role <> 'parent' then
    insert into public.notifications (school_id, user_id, student_id, category, title, body, link_path)
    select new.school_id, psl.parent_user_id, new.student_id, 'message',
           'New Message from School',
           left(new.body, 140),
           '/parent/messages'
    from public.parent_student_links psl
    where psl.student_id = new.student_id and psl.status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_parent_teacher_message on public.parent_teacher_messages;
create trigger trg_notify_parent_teacher_message
  after insert on public.parent_teacher_messages
  for each row execute function public.notify_on_parent_teacher_message();

create or replace function public.notify_parent_on_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.att_date = current_date then
    insert into public.notifications (school_id, user_id, student_id, category, title, body, link_path)
    select new.school_id, psl.parent_user_id, new.student_id, 'attendance',
           'Attendance Updated: ' || initcap(new.status),
           case
             when new.check_out_at is not null then 'Child checked out' || case when new.pickup_person_name <> '' then ' with ' || new.pickup_person_name else '' end
             when new.check_in_at is not null then 'Child checked in at school'
             else 'Marked ' || new.status || ' for ' || to_char(new.att_date, 'DD Mon YYYY')
           end,
           '/parent/attendance'
    from public.parent_student_links psl
    where psl.student_id = new.student_id and psl.status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_parent_attendance on public.attendance_records;
create trigger trg_notify_parent_attendance
  after insert or update on public.attendance_records
  for each row execute function public.notify_parent_on_attendance();

-- ─── 8. Preschool Student Learning Activities & Progress ──────────────────────
create table if not exists public.student_learning_activities (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  activity_type text not null check (activity_type in ('colors', 'shapes', 'letters', 'numbers', 'vocabulary', 'story', 'drawing')),
  domain text not null default 'early_literacy',
  instructions text not null default '',
  payload_json jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.student_activity_progress (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  activity_id uuid not null references public.student_learning_activities(id) on delete cascade,
  status text not null default 'completed' check (status in ('in_progress', 'completed')),
  stars int not null default 1 check (stars >= 0 and stars <= 3),
  attempts int not null default 1,
  teacher_feedback text not null default '',
  approved_for_student boolean not null default true,
  completed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, activity_id)
);

create index if not exists student_learning_activities_school_idx
  on public.student_learning_activities(school_id, class_id, is_published);
create index if not exists student_activity_progress_student_idx
  on public.student_activity_progress(student_id, completed_at desc);

alter table public.student_learning_activities enable row level security;
alter table public.student_activity_progress enable row level security;

grant select, insert, update, delete on public.student_learning_activities to authenticated;
grant select, insert, update on public.student_activity_progress to authenticated;

create policy "authorized users read learning activities"
on public.student_learning_activities for select to authenticated
using (
  public.has_central_role()
  or public.is_school_leadership(school_id)
  or (
    public.has_school_role(school_id, array['teacher']::public.app_role[])
    and (class_id is null or public.can_access_class(class_id, school_id))
  )
  or (
    is_published = true
    and exists (
      select 1 from public.students s
      where s.school_id = student_learning_activities.school_id
        and (student_learning_activities.class_id is null or student_learning_activities.class_id = s.class_id)
        and (
          (s.user_id = auth.uid() and public.has_school_role(s.school_id, array['student']::public.app_role[]))
          or public.is_active_parent_of(s.id)
        )
    )
  )
);

create policy "staff manage learning activities"
on public.student_learning_activities for all to authenticated
using (
  public.has_central_role()
  or (
    public.school_is_writable(school_id)
    and (
      public.is_school_leadership(school_id)
      or (class_id is not null and public.can_access_class(class_id, school_id))
    )
  )
)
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

create policy "authorized users read student activity progress"
on public.student_activity_progress for select to authenticated
using (
  public.can_access_student_portal(student_id)
  or public.is_active_parent_of(student_id)
);

create policy "student or authorized staff insert activity progress"
on public.student_activity_progress for insert to authenticated
with check (
  public.school_is_writable(school_id)
  and public.can_access_student_portal(student_id)
);

create policy "student or authorized staff update activity progress"
on public.student_activity_progress for update to authenticated
using (
  public.school_is_writable(school_id)
  and public.can_access_student_portal(student_id)
)
with check (
  public.school_is_writable(school_id)
  and public.can_access_student_portal(student_id)
);

notify pgrst, 'reload schema';
