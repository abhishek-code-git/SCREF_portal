-- Preschool Principal & Teacher security, RLS, and workflow regression tests.
-- Simulates authenticated users by switching the transaction role to
-- `authenticated` and swapping request.jwt.claims inside a rolled-back
-- transaction. Prints one PASS/FAIL line per assertion.

begin;

-- Fixture schools, classes, staff/teachers, students, and parent link
insert into public.schools (id, code, name) values
  ('11111111-1111-1111-1111-111111111111', 'PRE-A', 'Preschool Centre A'),
  ('22222222-2222-2222-2222-222222222222', 'PRE-B', 'Preschool Centre B');

insert into public.memberships (user_id, school_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'school_principal'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'school_principal'),
  ('11111111-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'teacher'),
  ('22222222-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'teacher'),
  ('99999999-aaaa-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'parent');

insert into public.age_groups (id, school_id, name, min_months, max_months) values
  ('aaaaaaaa-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Toddler', 18, 30);

insert into public.classes (id, school_id, name, section, age_group_id, capacity) values
  ('cccccccc-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Sunshine', 'A', 'aaaaaaaa-1111-1111-1111-111111111111', 15),
  ('cccccccc-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Rainbow', 'B', 'aaaaaaaa-1111-1111-1111-111111111111', 15);

insert into public.class_teacher_assignments (school_id, class_id, teacher_user_id, is_class_teacher) values
  ('11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', '11111111-aaaa-0000-0000-000000000001', true),
  ('11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', '22222222-aaaa-0000-0000-000000000001', true);

insert into public.students (id, school_id, class_id, full_name, roll_no, status) values
  ('dddddddd-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'Child One', 1, 'active'),
  ('dddddddd-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', 'Child Two', 1, 'active');

insert into public.parent_student_links (school_id, parent_user_id, student_id, relationship) values
  ('11111111-1111-1111-1111-111111111111', '99999999-aaaa-0000-0000-000000000001', 'dddddddd-1111-1111-1111-111111111111', 'Mother');

insert into public.authorized_pickups (id, school_id, student_id, full_name, relationship, phone, is_active) values
  ('eeeeeeee-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', 'Grandma Asha', 'Grandmother', '9876543210', true);

insert into public.attendance_records (id, school_id, class_id, student_id, att_date, status) values
  ('ffffffff-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', current_date - 1, 'present');

insert into public.activity_plans (id, school_id, class_id, age_group_id, title, domain, plan_date, status, created_by) values
  ('abababab-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-111111111111', 'Finger Painting', 'creative_art', current_date, 'scheduled', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('abababab-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', 'aaaaaaaa-1111-1111-1111-111111111111', 'Music Circle', 'music_movement', current_date, 'scheduled', 'aaaaaaaa-0000-0000-0000-000000000001');

insert into public.incident_reports (id, school_id, class_id, student_id, title, description, severity, status, reported_by) values
  ('cdcdcdcd-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', 'Minor knee scrape', 'Tripped during outdoor play', 'low', 'open', '11111111-aaaa-0000-0000-000000000001'),
  ('cdcdcdcd-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', 'dddddddd-2222-2222-2222-222222222222', 'Other room bump', 'Bumped elbow on mat', 'low', 'open', '22222222-aaaa-0000-0000-000000000001');

insert into public.child_observations (id, school_id, class_id, student_id, domain, milestone_title, teacher_notes, parent_summary, review_status, observed_by) values
  ('efefefef-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', 'language', 'Two-word phrases', 'Observed in circle time', 'Used clear phrases', 'published', '11111111-aaaa-0000-0000-000000000001'),
  ('efefefef-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', 'motor', 'Draft note', 'Unpublished observation', '', 'draft', '11111111-aaaa-0000-0000-000000000001');

insert into public.parent_daily_updates (id, school_id, class_id, student_id, update_date, summary_text, status, drafted_by) values
  ('f0f0f0f0-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', current_date, 'Published day summary', 'published', '11111111-aaaa-0000-0000-000000000001'),
  ('f0f0f0f0-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', 'dddddddd-1111-1111-1111-111111111111', current_date, 'Pending approval summary', 'pending_approval', '11111111-aaaa-0000-0000-000000000001');

create temp table test_results (test text, outcome text);

-- 1. Teacher 1 (assigned to Sunshine A) vs Rainbow B
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-aaaa-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'teacher_sees_assigned_activity_plan_only',
  case when count(*) = 1 and min(id::text) = 'abababab-1111-1111-1111-111111111111' then 'PASS' else 'FAIL' end
from public.activity_plans;

insert into test_results
select 'teacher_sees_assigned_incidents_only',
  case when count(*) = 1 and min(id::text) = 'cdcdcdcd-1111-1111-1111-111111111111' then 'PASS' else 'FAIL' end
from public.incident_reports;

do $$
begin
  insert into public.activity_completions (school_id, activity_plan_id, class_id, completed_by, observation_notes)
  values ('11111111-1111-1111-1111-111111111111', 'abababab-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-111111111111', '11111111-aaaa-0000-0000-000000000001', 'Completed');
  insert into test_results values ('teacher_completes_assigned_activity', 'PASS');
exception when others then
  insert into test_results values ('teacher_completes_assigned_activity', 'FAIL: ' || sqlerrm);
end $$;

do $$
begin
  insert into public.daily_care_logs (school_id, class_id, student_id, meals_notes, logged_by)
  values ('11111111-1111-1111-1111-111111111111', 'cccccccc-2222-2222-2222-222222222222', 'dddddddd-2222-2222-2222-222222222222', 'Ate all fruit', '11111111-aaaa-0000-0000-000000000001');
  insert into test_results values ('teacher_blocked_from_unassigned_class_care_log', 'FAIL');
exception when others then
  insert into test_results values ('teacher_blocked_from_unassigned_class_care_log', 'PASS');
end $$;

do $$
begin
  update public.attendance_records
  set status = 'absent'
  where id = 'ffffffff-1111-1111-1111-111111111111';
  insert into test_results values ('teacher_blocked_from_historical_attendance_edit', 'FAIL');
exception when others then
  insert into test_results values ('teacher_blocked_from_historical_attendance_edit', 'PASS');
end $$;

-- 2. Parent of Child One: published gating & incident isolation
set local request.jwt.claims = '{"sub":"99999999-aaaa-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'parent_sees_only_published_updates',
  case when count(*) = 1 and min(status) = 'published' then 'PASS' else 'FAIL' end
from public.parent_daily_updates;

insert into test_results
select 'parent_sees_only_published_observations',
  case when count(*) = 1 and min(review_status) = 'published' then 'PASS' else 'FAIL' end
from public.child_observations;

insert into test_results
select 'parent_never_sees_incident_reports',
  case when count(*) = 0 then 'PASS' else 'FAIL' end
from public.incident_reports;

-- 3. Principal of School A sees completion & can update historical attendance
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'principal_sees_teacher_activity_completion',
  case when count(*) = 1 then 'PASS' else 'FAIL' end
from public.activity_completions;

do $$
begin
  update public.attendance_records
  set status = 'late'
  where id = 'ffffffff-1111-1111-1111-111111111111';
  insert into test_results values ('principal_can_edit_historical_attendance', 'PASS');
exception when others then
  insert into test_results values ('principal_can_edit_historical_attendance', 'FAIL: ' || sqlerrm);
end $$;

-- 4. Principal of School B cannot see School A preschool data
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000001","role":"authenticated"}';

insert into test_results
select 'cross_school_preschool_isolation',
  case when count(*) = 0 then 'PASS' else 'FAIL' end
from public.activity_plans
where school_id = '11111111-1111-1111-1111-111111111111';

select * from test_results;

rollback;
