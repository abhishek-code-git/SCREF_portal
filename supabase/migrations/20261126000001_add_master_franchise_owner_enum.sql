-- Step 1 of role model repair: add 'master_franchise_owner' to public.app_role enum.
-- Must be committed in its own migration/transaction before any DML/DDL references the new enum value.
alter type public.app_role add value if not exists 'master_franchise_owner';
