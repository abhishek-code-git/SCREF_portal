-- Parent Portal & Preschool Student Portal RLS + synchronization regression tests.
-- Simulates authenticated users inside a rolled-back transaction and outputs PASS/FAIL per test.

begin;

insert into public.schools (id, code, name, status) values
  ('11111111-1111-1111-1111-111111111111', 'PAR-A', 'Preschool A', 'active'),
  ('22222222-2222-2222-2222-222222222222', 'PAR-B', 'Preschool B', 'active');

insert into public.memberships (user_id, school_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'school_principal'),
  ('11111111-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'teacher'),
  ('22222222-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'teacher'),
  ('99999999-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'parent'),
  ('99999999-bbbb-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'parent'),
  ('77777777-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'student');

insert into public.classes (id, school_id, name, section) values
  ('cccccccc-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Nursery', 'A'),
  ('cccccccc-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'KG', 'B');

insert into public.class_teacher_assignments (school_id, class_id, teacher_user_id, is_class_teacher) values
  ('11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', '11111111-aaaa-0000-0000-000000000001', true),
  ('11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', '22222222-aaaa-0000-0000-000000000001', true);

insert into public.students (id, school_id, class_id, full_name, roll_no, status, user_id) values
  ('dddddddd-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'Child One', 1, 'active', '77777777-aaaa-0000-0000-000000000001'),
  ('dddddddd-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'Child Two', 2, 'active', null),
  ('dddddddd-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', 'Other Family Child', 1, 'active', null);

insert into public.parent_student_links (id, school_id, parent_user_id, student_id, relationship, status, is_primary) values
  ('eeeeeeee-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', '99999999-aaaa-0000-0000-000000000001', 'dddddddd-1111-1111-1111-111111111111', 'Mother', 'active', true),
  ('eeeeeeee-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '99999999-aaaa-0000-0000-000000000001', 'dddddddd-2222-2222-2222-222222222222', 'Mother', 'active', false),
  ('eeeeeeee-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', '99999999-bbbb-0000-0000-000000000001', 'dddddddd-3333-3333-3333-333333333333', 'Father', 'active', true);

insert into public.student_learning_activities (id, school_id, class_id, title, activity_type, is_published) values
  ('abababab-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'Red Apple Match', 'colors', true);

insert into public.student_activity_progress (school_id, student_id, activity_id, status, stars) values
  ('11111111-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', 'abababab-1111-1111-1111-111111111111', 'completed', 3),
  ('11111111-1111-1111-1111-111111111111', 'dddddddd-2222-2222-2222-222222222222', 'abababab-1111-1111-1111-111111111111', 'completed', 2);

insert into public.school_events (school_id, title, event_type, start_date, end_date, audience) values
  ('11111111-1111-1111-1111-111111111111', 'Parents PTM', 'ptm', current_date + 2, current_date + 2, 'parents'),
  ('11111111-1111-1111-1111-111111111111', 'Teachers Only Workshop', 'event', current_date + 3, current_date + 3, 'teachers');

create temp table test_results (test text, outcome text);

-- 1. Teacher records today's attendance & daily update -> parent sees them + notification
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-aaaa-0000-0000-000000000001","role":"authenticated"}';

insert into public.attendance_records (school_id, class_id, student_id, att_date, status, marked_by)
values ('11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', current_date, 'present', '11111111-aaaa-0000-0000-000000000001');

insert into public.parent_daily_updates (school_id, class_id, student_id, update_date, summary_text, status, drafted_by)
values ('11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', current_date, 'Had a joyful art session!', 'published', '11111111-aaaa-0000-0000-000000000001');

insert into test_results
select 'teacher_supervised_portal_access_isolated_to_assigned_class',
  case when public.can_access_student_portal('dddddddd-1111-1111-1111-111111111111')
        and not public.can_access_student_portal('dddddddd-3333-3333-3333-333333333333')
       then 'PASS' else 'FAIL' end;

-- 2. Parent A: multi-child access, IDOR protection, message privacy, audience filtering, notifications
set local request.jwt.claims = '{"sub":"99999999-aaaa-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'parent_a_sees_two_linked_children_only',
  case when count(*) = 2 then 'PASS' else 'FAIL' end
from public.students;

insert into test_results
select 'parent_a_sees_synced_attendance_and_report',
  case when (select count(*) from public.attendance_records) = 1
        and (select count(*) from public.parent_daily_updates) = 1
       then 'PASS' else 'FAIL' end;

insert into test_results
select 'parent_a_received_in_app_notifications',
  case when count(*) >= 2 then 'PASS' else 'FAIL' end
from public.notifications;

insert into test_results
select 'parent_a_sees_only_parent_or_all_events',
  case when count(*) = 1 and min(title) = 'Parents PTM' then 'PASS' else 'FAIL' end
from public.school_events;

insert into public.parent_teacher_messages (school_id, student_id, sender_user_id, recipient_user_id, sender_role, body)
values ('11111111-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', '99999999-aaaa-0000-0000-000000000001', '11111111-aaaa-0000-0000-000000000001', 'parent', 'Private message for Child One');

-- Parent B cannot read Parent A's private message
set local request.jwt.claims = '{"sub":"99999999-bbbb-0000-0000-000000000001","role":"authenticated"}';
insert into test_results
select 'parent_b_cannot_read_parent_a_messages',
  case when count(*) = 0 then 'PASS' else 'FAIL' end
from public.parent_teacher_messages;

-- 3. Student 1 sees only own student record & own progress
set local request.jwt.claims = '{"sub":"77777777-aaaa-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'student_sees_own_record_only',
  case when count(*) = 1 and min(id::text) = 'dddddddd-1111-1111-1111-111111111111' then 'PASS' else 'FAIL' end
from public.students;

insert into test_results
select 'student_sees_own_progress_only',
  case when count(*) = 1 and min(student_id::text) = 'dddddddd-1111-1111-1111-111111111111' then 'PASS' else 'FAIL' end
from public.student_activity_progress;

-- 4. Revoke guardian link -> Parent A loses access to Child One
reset role;
update public.parent_student_links
set status = 'revoked', revoked_at = now()
where id = 'eeeeeeee-1111-1111-1111-111111111111';

set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-aaaa-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'revoked_guardian_loses_access_to_child_one',
  case when count(*) = 1 and min(id::text) = 'dddddddd-2222-2222-2222-222222222222' then 'PASS' else 'FAIL' end
from public.students;

select * from test_results;

rollback;
