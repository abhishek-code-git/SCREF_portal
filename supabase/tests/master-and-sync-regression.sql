-- Master Franchise, Central Admin, Hierarchy Sync & Phase 8 RLS Regression Suite
-- Run inside a rolled-back transaction in Supabase SQL Editor.
begin;

-- Fixtures
insert into public.master_franchises (id, name, status) values
  ('90000000-0000-0000-0000-000000000001', 'Sync Master Active', 'active'),
  ('90000000-0000-0000-0000-000000000002', 'Sync Master Suspended', 'suspended');

insert into public.master_franchise_territories (id, master_franchise_id, territory) values
  ('91000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', 'Sync Territory 1'),
  ('91000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000002', 'Sync Territory 2');

insert into public.franchises (id, master_franchise_id, territory_id, name, status) values
  ('92000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001', 'Sync Franchise Active', 'active'),
  ('92000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000002', '91000000-0000-0000-0000-000000000002', 'Sync Franchise Under Susp Master', 'suspended');

insert into public.schools (id, code, name, franchise_id, status, created_by) values
  ('93000000-0000-0000-0000-000000000001', 'SYNC-S1', 'Sync School Active', '92000000-0000-0000-0000-000000000001', 'active', '94000000-0000-0000-0000-000000000001'),
  ('93000000-0000-0000-0000-000000000002', 'SYNC-S2', 'Sync School Onboarding', '92000000-0000-0000-0000-000000000001', 'onboarding', '94000000-0000-0000-0000-000000000003'),
  ('93000000-0000-0000-0000-000000000003', 'SYNC-S3', 'Sync School Suspended Master', '92000000-0000-0000-0000-000000000002', 'active', '94000000-0000-0000-0000-000000000002');

insert into public.classes (id, school_id, name, section) values
  ('95000000-0000-0000-0000-000000000001', '93000000-0000-0000-0000-000000000001', 'Grade 1', 'A');

insert into public.students (id, school_id, class_id, full_name, parent_name, parent_phone, status) values
  ('96000000-0000-0000-0000-000000000001', '93000000-0000-0000-0000-000000000001', '95000000-0000-0000-0000-000000000001', 'Active Student', 'Parent A', '+919000000001', 'active'),
  ('96000000-0000-0000-0000-000000000002', '93000000-0000-0000-0000-000000000001', '95000000-0000-0000-0000-000000000001', 'Left Student', 'Parent B', '+919000000002', 'left');

insert into public.memberships (user_id, master_franchise_id, role) values
  ('94000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000001', 'master_franchise_owner'),
  ('94000000-0000-0000-0000-000000000004', '90000000-0000-0000-0000-000000000002', 'master_franchise_owner');

insert into public.memberships (user_id, franchise_id, role) values
  ('94000000-0000-0000-0000-000000000003', '92000000-0000-0000-0000-000000000001', 'franchise_owner');

insert into public.memberships (user_id, school_id, role) values
  ('94000000-0000-0000-0000-000000000001', null, 'central_super_admin'),
  ('94000000-0000-0000-0000-000000000005', '93000000-0000-0000-0000-000000000001', 'school_principal'),
  ('94000000-0000-0000-0000-000000000006', '93000000-0000-0000-0000-000000000001', 'parent');

insert into public.parent_student_links (school_id, parent_user_id, student_id) values
  ('93000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000006', '96000000-0000-0000-0000-000000000001');

create temp table sync_results (test text, outcome text);
set local role authenticated;

-- 1. Master overview & stats count active students only
select set_config('request.jwt.claims', '{"sub":"94000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
insert into sync_results select 'SYNC01 master_franchise_overview counts active students only',
  case when (select student_count from public.master_franchise_overview('90000000-0000-0000-0000-000000000001')) = 1 then 'PASS' else 'FAIL' end;

insert into sync_results select 'SYNC02 master_schools_list returns schools with franchise_name',
  case when (select count(*) from public.master_schools_list('90000000-0000-0000-0000-000000000001')) = 2 then 'PASS' else 'FAIL' end;

insert into sync_results select 'SYNC03 master_team_directory returns owner and principal',
  case when (select count(*) from public.master_team_directory('90000000-0000-0000-0000-000000000001')) = 2 then 'PASS' else 'FAIL' end;

-- 2. Suspended master owner still reads master_schools_list & master_team_directory in read-only mode
select set_config('request.jwt.claims', '{"sub":"94000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
insert into sync_results select 'SYNC04 suspended master owner still reads master_schools_list',
  case when (select count(*) from public.master_schools_list('90000000-0000-0000-0000-000000000002')) = 1 then 'PASS' else 'FAIL' end;

-- 3. Central Admin onboarding decision with decline_reason + central_network_reports
select set_config('request.jwt.claims', '{"sub":"94000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
do $$
declare v_s public.schools;
begin
  select * into v_s from public.central_decide_school_onboarding('93000000-0000-0000-0000-000000000002', 'rejected', 'Incomplete fire NOC');
  if v_s.status = 'rejected' and v_s.decline_reason = 'Incomplete fire NOC' then
    insert into sync_results values ('SYNC05 central_decide_school_onboarding stores decline_reason', 'PASS');
  else
    insert into sync_results values ('SYNC05 central_decide_school_onboarding stores decline_reason', 'FAIL');
  end if;
end $$;

insert into sync_results select 'SYNC06 central_network_reports returns school metrics for central admin',
  case when exists (select 1 from public.central_network_reports() where school_id = '93000000-0000-0000-0000-000000000001' and student_count = 1) then 'PASS' else 'FAIL' end;

-- 4. Franchise owner cannot call central_decide_school_onboarding or central_network_reports
select set_config('request.jwt.claims', '{"sub":"94000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.central_decide_school_onboarding('93000000-0000-0000-0000-000000000002', 'active', '');
    insert into sync_results values ('SYNC07 franchisee blocked from central_decide_school_onboarding', 'FAIL');
  exception when others then
    insert into sync_results values ('SYNC07 franchisee blocked from central_decide_school_onboarding', 'PASS');
  end;
end $$;
insert into sync_results select 'SYNC08 franchisee gets zero rows from central_network_reports',
  case when not exists (select 1 from public.central_network_reports()) then 'PASS' else 'FAIL' end;

-- 5. Parent portal isolation: parent sees only linked student
select set_config('request.jwt.claims', '{"sub":"94000000-0000-0000-0000-000000000006","role":"authenticated"}', true);
insert into sync_results select 'SYNC09 parent sees only linked student row',
  case when (select count(*) from public.students) = 1
        and exists (select 1 from public.students where id = '96000000-0000-0000-0000-000000000001')
  then 'PASS' else 'FAIL' end;

reset role;
select * from sync_results order by test;
rollback;
