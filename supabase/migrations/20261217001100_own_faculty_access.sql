-- =====================================================================
-- IUSF 2027 — The assigned faculty gives access to its own submissions
--   Corrects 20261217001000, which hid them. An admin who is not a Super
--   Admin sees
--     A. their own faculty: its abstracts, and its projects without any
--        other faculty; whatever is ticked as allowed, also when nothing is;
--     B. joint projects of their assigned faculty and at least one other
--        faculty from their list of allowed faculties.
--   Allowed faculties add only B: no abstract and no project of another
--   faculty without the assigned one. Without an assigned faculty nothing is
--   visible. Super Admins see everything.
--   Reviewers still need the assignment, and roles keep their permissions.
-- Every list, search, detail, change, export, statistic and report asks
-- private.visible_submissions(), so the rule changes in this one place.
-- No table, column, row, policy or right changes: the submission tables stay
-- closed to visitors and signed-in users (RLS on, no rights, no policies).
-- Idempotent: safe to run more than once.
-- =====================================================================

create or replace function private.visible_submissions(p_type text, p_user uuid default auth.uid())
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select a.user_id, a.role = 'super_admin' as sees_all, a.assigned_faculty_id
      from public.admin_users a
     where a.user_id = p_user and a.is_active
  )
  select s.id
    from public.abstract_submissions s cross join me
   where p_type = 'abstract' and (me.sees_all or s.faculty_id = me.assigned_faculty_id)
  union all
  select p.id
    from public.project_submissions p cross join me
   where p_type = 'project'
     and (me.sees_all
          or (exists (select 1 from public.project_faculties pf
                       where pf.project_id = p.id and pf.faculty_id = me.assigned_faculty_id)
              and (-- A. a project of the assigned faculty alone
                   not exists (select 1 from public.project_faculties pf
                                where pf.project_id = p.id and pf.faculty_id <> me.assigned_faculty_id)
                   -- B. "other": the assigned faculty itself may be ticked as well, which must not count
                   or exists (select 1 from public.project_faculties pf
                                join public.admin_user_faculties x on x.faculty_id = pf.faculty_id and x.user_id = me.user_id
                               where pf.project_id = p.id and pf.faculty_id <> me.assigned_faculty_id))))
$$;

-- The faculties an admin works with: all for a Super Admin, otherwise the assigned
-- one with the other allowed ones, or none without an assigned faculty.
-- For filters and statistics only, it does not open any submission.
create or replace function private.scope_faculties(p_user uuid default auth.uid())
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when a.role = 'super_admin' then array(select f.id from public.faculties f)
                when a.assigned_faculty_id is null then '{}'::uuid[]
                else a.assigned_faculty_id || array(select x.faculty_id from public.admin_user_faculties x
                                                     where x.user_id = a.user_id and x.faculty_id <> a.assigned_faculty_id) end
      from public.admin_users a
     where a.user_id = p_user and a.is_active), '{}'::uuid[])
$$;

revoke execute on function
  private.visible_submissions(text, uuid),
  private.scope_faculties(uuid)
from public;
