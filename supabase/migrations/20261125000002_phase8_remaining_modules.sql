-- Phase 8: Remaining Modules (Fees & Finance, Parent Portal, Transport, Communication, Leave Management, Biometric Attendance)

-- ─── 1. Fees & Finance ──────────────────────────────────────────────────────

create sequence if not exists public.fee_receipt_seq start 1;
grant usage, select on sequence public.fee_receipt_seq to authenticated;

create table if not exists public.fee_structures (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  name text not null,
  category text not null default 'Tuition',
  amount_inr numeric(12,2) not null check (amount_inr >= 0),
  frequency text not null default 'quarterly' check (frequency in ('monthly', 'quarterly', 'annual', 'one_time')),
  academic_year text not null default '2026-27',
  created_at timestamptz not null default now()
);

create table if not exists public.fee_invoices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  fee_structure_id uuid references public.fee_structures(id) on delete set null,
  title text not null,
  amount_inr numeric(12,2) not null check (amount_inr >= 0),
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'waived')),
  paid_at timestamptz,
  payment_mode text not null default '',
  receipt_no text not null default '',
  notes text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists fee_structures_school_idx on public.fee_structures(school_id);
create index if not exists fee_invoices_school_status_idx on public.fee_invoices(school_id, status, due_date);
create index if not exists fee_invoices_student_idx on public.fee_invoices(student_id);

-- ─── 2. Parent Accounts & Portal ────────────────────────────────────────────

create table if not exists public.parent_student_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  parent_user_id uuid not null,
  student_id uuid not null references public.students(id) on delete cascade,
  relationship text not null default 'Parent',
  created_at timestamptz not null default now(),
  unique (parent_user_id, student_id)
);

create table if not exists public.parent_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  parent_user_id uuid not null default auth.uid(),
  student_id uuid references public.students(id) on delete set null,
  category text not null default 'General',
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_review', 'resolved', 'closed')),
  response text not null default '',
  responded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists parent_links_parent_idx on public.parent_student_links(parent_user_id);
create index if not exists parent_links_school_idx on public.parent_student_links(school_id);
create index if not exists parent_requests_school_idx on public.parent_requests(school_id, status);

-- ─── 3. Transport Management ────────────────────────────────────────────────

create table if not exists public.transport_routes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  route_name text not null,
  vehicle_no text not null default '',
  driver_name text not null default '',
  driver_phone text not null default '',
  capacity int not null default 40 check (capacity > 0),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

create table if not exists public.transport_stops (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  route_id uuid not null references public.transport_routes(id) on delete cascade,
  stop_name text not null,
  pickup_time text not null default '',
  drop_time text not null default '',
  stop_order int not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.student_transport_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  route_id uuid not null references public.transport_routes(id) on delete cascade,
  stop_id uuid references public.transport_stops(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  unique (student_id)
);

create index if not exists transport_routes_school_idx on public.transport_routes(school_id);
create index if not exists transport_stops_route_idx on public.transport_stops(route_id, stop_order);
create index if not exists student_transport_school_idx on public.student_transport_assignments(school_id);

-- ─── 4. Communication Logs (In-app, Email, SMS, WhatsApp) ───────────────────

create table if not exists public.communication_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  channel text not null default 'in_app' check (channel in ('in_app', 'sms', 'whatsapp', 'email')),
  audience text not null default 'parents',
  target_class_id uuid references public.classes(id) on delete set null,
  subject text not null default '',
  message text not null,
  recipient_count int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'queued', 'sent', 'failed')),
  provider_note text not null default '',
  scheduled_at timestamptz,
  sent_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists communication_logs_school_idx on public.communication_logs(school_id, created_at desc);

-- ─── 5. Leave Management ────────────────────────────────────────────────────

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  applicant_user_id uuid not null default auth.uid(),
  student_id uuid references public.students(id) on delete cascade,
  applicant_type text not null default 'staff' check (applicant_type in ('staff', 'student')),
  leave_type text not null default 'Casual',
  start_date date not null,
  end_date date not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by uuid,
  review_note text not null default '',
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists leave_requests_school_idx on public.leave_requests(school_id, status, start_date desc);

-- ─── 6. Biometric Devices & Attendance Logs ─────────────────────────────────

create table if not exists public.biometric_devices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  device_name text not null,
  serial_no text not null,
  location text not null default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  unique (school_id, serial_no)
);

create table if not exists public.biometric_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  device_id uuid references public.biometric_devices(id) on delete set null,
  external_user_code text not null,
  student_id uuid references public.students(id) on delete set null,
  user_id uuid,
  punched_at timestamptz not null default now(),
  direction text not null default 'in' check (direction in ('in', 'out')),
  sync_status text not null default 'unmatched' check (sync_status in ('matched', 'unmatched', 'synced_to_attendance')),
  created_at timestamptz not null default now()
);

create index if not exists biometric_logs_school_idx on public.biometric_logs(school_id, punched_at desc);

-- ─── 7. Grants & RLS ────────────────────────────────────────────────────────

grant select, insert, update, delete on
  public.fee_structures,
  public.fee_invoices,
  public.parent_student_links,
  public.parent_requests,
  public.transport_routes,
  public.transport_stops,
  public.student_transport_assignments,
  public.communication_logs,
  public.leave_requests,
  public.biometric_devices,
  public.biometric_logs
to authenticated;

grant all on
  public.fee_structures,
  public.fee_invoices,
  public.parent_student_links,
  public.parent_requests,
  public.transport_routes,
  public.transport_stops,
  public.student_transport_assignments,
  public.communication_logs,
  public.leave_requests,
  public.biometric_devices,
  public.biometric_logs
to service_role;

alter table public.fee_structures enable row level security;
alter table public.fee_invoices enable row level security;
alter table public.parent_student_links enable row level security;
alter table public.parent_requests enable row level security;
alter table public.transport_routes enable row level security;
alter table public.transport_stops enable row level security;
alter table public.student_transport_assignments enable row level security;
alter table public.communication_logs enable row level security;
alter table public.leave_requests enable row level security;
alter table public.biometric_devices enable row level security;
alter table public.biometric_logs enable row level security;

-- Fee structures
create policy "finance team reads fee structures"
on public.fee_structures for select to authenticated
using (
  public.has_central_role()
  or public.has_school_role(school_id, array['franchise_owner','school_principal','accountant','admissions_staff']::public.app_role[])
);

create policy "finance team manages fee structures"
on public.fee_structures for all to authenticated
using (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','accountant']::public.app_role[]) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','accountant']::public.app_role[]) and public.school_is_writable(school_id))
);

-- Fee invoices
create policy "finance team and families read fee invoices"
on public.fee_invoices for select to authenticated
using (
  public.has_central_role()
  or public.has_school_role(school_id, array['franchise_owner','school_principal','accountant']::public.app_role[])
  or exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid())
  or exists (select 1 from public.parent_student_links psl where psl.student_id = fee_invoices.student_id and psl.parent_user_id = auth.uid())
);

create policy "finance team manages fee invoices"
on public.fee_invoices for all to authenticated
using (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','accountant']::public.app_role[]) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','accountant']::public.app_role[]) and public.school_is_writable(school_id))
);

-- Parent links
create policy "leadership and parents read parent links"
on public.parent_student_links for select to authenticated
using (
  public.has_central_role()
  or parent_user_id = auth.uid()
  or public.is_school_leadership(school_id)
);

create policy "leadership manages parent links"
on public.parent_student_links for all to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

-- Parent requests
create policy "leadership and parents read parent requests"
on public.parent_requests for select to authenticated
using (
  public.has_central_role()
  or parent_user_id = auth.uid()
  or public.is_school_leadership(school_id)
);

create policy "parents submit requests"
on public.parent_requests for insert to authenticated
with check (
  parent_user_id = auth.uid()
  and public.has_school_role(school_id, array['parent']::public.app_role[])
  and public.school_is_writable(school_id)
);

create policy "leadership updates parent requests"
on public.parent_requests for update to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

-- Allow parents to read their linked students' records
create policy "parents read linked students"
on public.students for select to authenticated
using (
  exists (
    select 1 from public.parent_student_links psl
    where psl.student_id = students.id and psl.parent_user_id = auth.uid()
  )
);

create policy "parents read linked student attendance"
on public.attendance_records for select to authenticated
using (
  exists (
    select 1 from public.parent_student_links psl
    where psl.student_id = attendance_records.student_id and psl.parent_user_id = auth.uid()
  )
);

-- Transport
create policy "school members read transport routes"
on public.transport_routes for select to authenticated
using (public.has_central_role() or public.is_school_member(school_id));

create policy "transport team manages routes"
on public.transport_routes for all to authenticated
using (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[]) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[]) and public.school_is_writable(school_id))
);

create policy "school members read transport stops"
on public.transport_stops for select to authenticated
using (public.has_central_role() or public.is_school_member(school_id));

create policy "transport team manages stops"
on public.transport_stops for all to authenticated
using (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[]) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[]) and public.school_is_writable(school_id))
);

create policy "transport team and families read assignments"
on public.student_transport_assignments for select to authenticated
using (
  public.has_central_role()
  or public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[])
  or exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid())
  or exists (select 1 from public.parent_student_links psl where psl.student_id = student_transport_assignments.student_id and psl.parent_user_id = auth.uid())
);

create policy "transport team manages assignments"
on public.student_transport_assignments for all to authenticated
using (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[]) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','transport_manager']::public.app_role[]) and public.school_is_writable(school_id))
);

-- Communication logs
create policy "leadership reads communication logs"
on public.communication_logs for select to authenticated
using (
  public.has_central_role()
  or public.has_school_role(school_id, array['franchise_owner','school_principal','admissions_staff']::public.app_role[])
);

create policy "leadership manages communication logs"
on public.communication_logs for all to authenticated
using (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','admissions_staff']::public.app_role[]) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.has_school_role(school_id, array['franchise_owner','school_principal','admissions_staff']::public.app_role[]) and public.school_is_writable(school_id))
);

-- Leave requests
create policy "school members read relevant leave requests"
on public.leave_requests for select to authenticated
using (
  public.has_central_role()
  or applicant_user_id = auth.uid()
  or public.is_school_leadership(school_id)
  or (student_id is not null and exists (
    select 1 from public.students s
    where s.id = leave_requests.student_id
      and public.can_access_class(s.class_id, s.school_id)
  ))
);

create policy "school members submit leave requests"
on public.leave_requests for insert to authenticated
with check (
  applicant_user_id = auth.uid()
  and public.is_school_member(school_id)
  and public.school_is_writable(school_id)
);

create policy "leadership reviews leave requests"
on public.leave_requests for update to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
  or (applicant_user_id = auth.uid() and status = 'pending' and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
  or (applicant_user_id = auth.uid() and status = 'cancelled' and public.school_is_writable(school_id))
);

-- Biometric devices & logs
create policy "leadership reads biometric devices"
on public.biometric_devices for select to authenticated
using (public.has_central_role() or public.is_school_leadership(school_id));

create policy "leadership manages biometric devices"
on public.biometric_devices for all to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

create policy "leadership reads biometric logs"
on public.biometric_logs for select to authenticated
using (public.has_central_role() or public.is_school_leadership(school_id));

create policy "leadership manages biometric logs"
on public.biometric_logs for all to authenticated
using (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
)
with check (
  public.has_central_role()
  or (public.is_school_leadership(school_id) and public.school_is_writable(school_id))
);

-- Helper RPC to mark invoice paid with atomic receipt number
create or replace function public.mark_fee_invoice_paid(
  _invoice_id uuid,
  _payment_mode text default 'Cash'
)
returns public.fee_invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.fee_invoices;
  v_updated public.fee_invoices;
begin
  select * into v_inv from public.fee_invoices where id = _invoice_id;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;

  if not public.has_central_role()
     and not public.has_school_role(v_inv.school_id, array['franchise_owner','school_principal','accountant']::public.app_role[]) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if not public.school_is_writable(v_inv.school_id) then
    raise exception 'School workspace is read-only' using errcode = '42501';
  end if;

  update public.fee_invoices
  set
    status = 'paid',
    paid_at = coalesce(paid_at, now()),
    payment_mode = coalesce(nullif(btrim(_payment_mode), ''), 'Cash'),
    receipt_no = case
      when nullif(btrim(receipt_no), '') is not null then receipt_no
      else 'RCP-' || lpad(nextval('public.fee_receipt_seq')::text, 6, '0')
    end
  where id = _invoice_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.mark_fee_invoice_paid(uuid, text) from public;
grant execute on function public.mark_fee_invoice_paid(uuid, text) to authenticated;
