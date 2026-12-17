-- =====================================================================
-- IUSF 2027 — Other faculties: only the joint projects shared with them
--   An admin who is not a Super Admin sees a submission only when
--     1. it is a joint project that includes their assigned faculty, and
--     2. it also includes at least one other faculty from their list of
--        allowed faculties (admin_user_faculties).
--   Neither list opens anything else: no abstracts, no project of a single
--   faculty, no joint project between other faculties. Without an assigned
--   faculty, or without another allowed one, nothing is visible.
--   Super Admins see everything, as before. Permissions of the roles do not
--   change: they say what can be done with the visible submissions, and
--   reviewers still need the assignment as well.
-- The rule is written once, in private.visible_submissions(). Lists, search,
-- details, changes, assignments, exports, statistics and reports all use it.
-- No table, column, row, policy or table right changes: the submission tables
-- stay closed to visitors and signed-in users (RLS on, no rights, no policies).
-- Idempotent: safe to run more than once.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The rule
-- ---------------------------------------------------------------------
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
    from public.abstract_submissions s
   where p_type = 'abstract' and exists (select 1 from me where me.sees_all)
  union all
  select p.id
    from public.project_submissions p cross join me
   where p_type = 'project'
     and (me.sees_all
          or (exists (select 1 from public.project_faculties pf
                       where pf.project_id = p.id and pf.faculty_id = me.assigned_faculty_id)
              -- "other": the assigned faculty itself may be ticked as well, which must not count
              and exists (select 1 from public.project_faculties pf
                            join public.admin_user_faculties x on x.faculty_id = pf.faculty_id and x.user_id = me.user_id
                           where pf.project_id = p.id and pf.faculty_id <> me.assigned_faculty_id)))
$$;

-- The faculties an admin works with: all for a Super Admin, otherwise the assigned
-- one with the other allowed ones, or none when one of the two is missing.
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
                when cardinality(o.others) > 0 then a.assigned_faculty_id || o.others
                else '{}'::uuid[] end
      from public.admin_users a
      cross join lateral (select array(select x.faculty_id from public.admin_user_faculties x
                                        where x.user_id = a.user_id and x.faculty_id <> a.assigned_faculty_id) as others) o
     where a.user_id = p_user and a.is_active), '{}'::uuid[])
$$;

create or replace function private.submission_in_scope(p_type text, p_id uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.visible_submissions(p_type, p_user) as v(id) where v.id = p_id)
$$;

-- Stops a change when the admin may not see one of the submissions.
create or replace function private.require_scope(p_type text, p_ids uuid[])
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from unnest(p_ids) as x(id)
              where private.submission_faculties(p_type, x.id) is not null
                and x.id not in (select private.visible_submissions(p_type))) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Lists, search and exports (admin_export_submissions calls this one)
-- ---------------------------------------------------------------------
create or replace function public.admin_list_submissions(
  p_type     text,
  p_search   text default null,
  p_faculty  uuid default null,
  p_theme    uuid default null,
  p_status   public.submission_status default null,
  p_sort     text default 'newest',
  p_limit    integer default 25,
  p_offset   integer default 0,
  p_full     boolean default false,
  p_scope    text default 'all'          -- all | mine | unassigned
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_all boolean := private.has_permission('submissions.view_all');
  v_review boolean := private.has_permission('submissions.review');
  v_contact boolean := private.has_permission('submissions.view_contact');
  v_scope text := coalesce(p_scope, 'all');
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 5000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_rows jsonb;
begin
  if p_type not in ('abstract', 'project') then raise exception 'invalid submission type' using errcode = '22023'; end if;
  if not v_all and not v_review then raise exception 'forbidden' using errcode = '42501'; end if;
  if not v_all then v_scope := 'mine'; end if;

  with subs as (
    select 'abstract'::text as type, a.id, a.reference_code, a.status, a.submitted_at, a.team_id, a.theme_id,
           a.word_count, a.locale, null::text as title, a.abstract_text as body, null::text as video_url,
           null::text as github_url, a.admin_notes, a.team_message, array[a.faculty_id] as faculty_ids
      from public.abstract_submissions a where p_type = 'abstract'
    union all
    select 'project', p.id, p.reference_code, p.status, p.submitted_at, p.team_id, p.theme_id,
           p.word_count, p.locale, p.title, p.description, p.video_url, p.github_url, p.admin_notes, p.team_message,
           array(select pf.faculty_id from public.project_faculties pf where pf.project_id = p.id)
      from public.project_submissions p where p_type = 'project'
  ), base as (
    select s.*, t.group_name, t.supervisor_name, t.whatsapp
      from subs s join public.teams t on t.id = s.team_id
     where s.id in (select private.visible_submissions(p_type))
       and (p_faculty is null or p_faculty = any (s.faculty_ids))
       and (p_theme is null
            or exists (select 1 from public.abstract_themes x where s.type = 'abstract' and x.abstract_id = s.id and x.theme_id = p_theme)
            or exists (select 1 from public.project_themes x where s.type = 'project' and x.project_id = s.id and x.theme_id = p_theme))
       and (p_status is null or s.status = p_status)
       and (v_scope <> 'mine' or exists (select 1 from public.submission_assignments x
                                          where x.submission_type = s.type and x.submission_id = s.id and x.reviewer_id = auth.uid()))
       and (v_scope <> 'unassigned' or not exists (select 1 from public.submission_assignments x
                                                    where x.submission_type = s.type and x.submission_id = s.id))
       and (v_q is null
            or position(v_q in lower(s.reference_code)) > 0
            or position(v_q in lower(coalesce(s.title, ''))) > 0
            or position(v_q in lower(t.group_name)) > 0
            or position(v_q in lower(t.supervisor_name)) > 0
            or (v_contact and position(v_q in t.whatsapp) > 0)
            or exists (select 1 from public.team_members m
                        where m.team_id = s.team_id
                          and (position(v_q in lower(m.full_name)) > 0
                               or (v_contact and position(v_q in lower(m.student_id)) > 0))))
  ), page as (
    select b.*, row_number() over (order by
             case when p_sort = 'oldest' then b.submitted_at end asc,
             case when p_sort = 'group' then lower(b.group_name) end asc,
             case when p_sort = 'status' then b.status::text end asc,
             b.submitted_at desc) as rn
      from base b
  )
  select (select count(*)::int from base),
         coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'type', p.type, 'reference_code', p.reference_code, 'status', p.status,
           'submitted_at', p.submitted_at, 'group_name', p.group_name, 'supervisor_name', p.supervisor_name,
           'whatsapp', case when v_contact then p.whatsapp else private.mask_phone(p.whatsapp) end,
           'word_count', p.word_count, 'locale', p.locale, 'title', p.title,
           'video_url', p.video_url, 'github_url', p.github_url,
           'faculties', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar) order by f.sort_order), '[]'::jsonb)
                           from public.faculties f where f.id = any (p.faculty_ids)),
           'theme', (select jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null)
                       from public.themes th where th.id = p.theme_id),
           'themes', private.submission_themes(p.type, p.id),
           'leader', (select jsonb_build_object('student_id', case when v_contact then m.student_id else private.mask_id(m.student_id) end, 'full_name', m.full_name)
                        from public.team_members m where m.team_id = p.team_id and m.is_leader),
           'member_count', (select count(*) from public.team_members m where m.team_id = p.team_id),
           'reviewers', (select coalesce(jsonb_agg(jsonb_build_object('id', au.user_id, 'name', coalesce(au.full_name, au.email)) order by au.full_name), '[]'::jsonb)
                           from public.submission_assignments x join public.admin_users au on au.user_id = x.reviewer_id
                          where x.submission_type = p.type and x.submission_id = p.id),
           'review_count', (select count(*) from public.submission_reviews r where r.submission_type = p.type and r.submission_id = p.id),
           'avg_score', (select round(avg(r.score)::numeric, 1) from public.submission_reviews r where r.submission_type = p.type and r.submission_id = p.id),
           'my_recommendation', (select r.recommendation from public.submission_reviews r
                                  where r.submission_type = p.type and r.submission_id = p.id and r.reviewer_id = auth.uid()),
           'members', case when p_full then
               (select jsonb_agg(jsonb_build_object('student_id', case when v_contact then m.student_id else private.mask_id(m.student_id) end,
                                                    'full_name', m.full_name, 'is_leader', m.is_leader) order by m.position)
                  from public.team_members m where m.team_id = p.team_id) end,
           'text', case when p_full then p.body end,
           'admin_notes', case when p_full and v_all then p.admin_notes end,
           'team_message', case when p_full then p.team_message end
         ) order by p.rn), '[]'::jsonb)
    into v_total, v_rows
    from page p
   where p.rn > v_offset and p.rn <= v_offset + v_limit;

  return jsonb_build_object('total', coalesce(v_total, 0), 'rows', coalesce(v_rows, '[]'::jsonb), 'masked', not v_contact, 'scope', v_scope);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Reviewers
-- ---------------------------------------------------------------------
-- Reviewers who can be assigned (active, role has submissions.review) and work with
-- at least one faculty of the signed-in admin. What each of them may see is decided
-- by private.visible_submissions() when they are assigned.
create or replace function public.admin_reviewer_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('submissions.assign') then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'user_id', a.user_id, 'name', coalesce(a.full_name, a.email), 'email', a.email, 'role', a.role,
             'assigned_faculty_id', a.assigned_faculty_id,
             'faculty_ids', to_jsonb(private.allowed_faculties(a.user_id)),
             'open', (select count(*) from public.submission_assignments x
                       where x.reviewer_id = a.user_id
                         and not exists (select 1 from public.submission_reviews r
                                          where r.submission_type = x.submission_type and r.submission_id = x.submission_id
                                            and r.reviewer_id = a.user_id)))
           order by coalesce(a.full_name, a.email)), '[]'::jsonb)
      from public.admin_users a
     where a.is_active
       and private.scope_faculties(a.user_id) && private.scope_faculties()
       and (a.role = 'super_admin' or exists (select 1 from public.role_permissions rp
                                               where rp.role_key = a.role and rp.permission_key = 'submissions.review')));
end;
$$;

create or replace function public.admin_assign_reviewer(p_type text, p_ids uuid[], p_reviewer uuid, p_assign boolean default true)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if not private.has_permission('submissions.assign') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_type not in ('abstract', 'project') then raise exception 'invalid submission type' using errcode = '22023'; end if;
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  perform private.require_scope(p_type, p_ids);
  if p_assign then
    if not exists (select 1 from public.admin_users a where a.user_id = p_reviewer and a.is_active
                     and (a.role = 'super_admin' or exists (select 1 from public.role_permissions rp
                                                             where rp.role_key = a.role and rp.permission_key = 'submissions.review'))) then
      raise exception 'reviewer cannot review' using errcode = '22023';
    end if;
    -- Only submissions the reviewer may see; an error when there is none.
    if not exists (select 1 from unnest(p_ids) as x(id) where x.id in (select private.visible_submissions(p_type, p_reviewer))) then
      raise exception 'reviewer has no access to this submission' using errcode = '22023';
    end if;
    with valid as (
      select distinct x.id from unnest(p_ids) as x(id) where x.id in (select private.visible_submissions(p_type, p_reviewer))
    ), ins as (
      insert into public.submission_assignments (submission_type, submission_id, reviewer_id, assigned_by)
      select p_type, v.id, p_reviewer, auth.uid() from valid v
      on conflict do nothing returning 1
    ) select count(*) into v_count from ins;
  else
    with del as (
      delete from public.submission_assignments
       where submission_type = p_type and submission_id = any (p_ids) and reviewer_id = p_reviewer returning 1
    ) select count(*) into v_count from del;
  end if;
  if v_count > 0 then
    perform private.audit(case when p_assign then 'assign_reviewer' else 'unassign_reviewer' end, p_type,
      jsonb_build_object('count', v_count, 'reviewer', (select email from public.admin_users where user_id = p_reviewer)));
  end if;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Statistics: only over the visible submissions
-- ---------------------------------------------------------------------
create or replace function public.admin_dashboard_stats(p_days integer default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 60), 7), 366);
  v_faculties uuid[] := private.scope_faculties();
  v_abstracts uuid[] := array(select private.visible_submissions('abstract'));
  v_projects uuid[] := array(select private.visible_submissions('project'));
begin
  if not private.has_any_permission('reports.view', 'submissions.view_all') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'abstracts', cardinality(v_abstracts),
      'projects', cardinality(v_projects),
      'teams', cardinality(v_abstracts) + cardinality(v_projects), -- one team per submission
      'students', (select count(distinct lower(m.student_id)) from public.team_members m
                    where exists (select 1 from public.abstract_submissions a where a.team_id = m.team_id and a.id = any (v_abstracts))
                       or exists (select 1 from public.project_submissions p where p.team_id = m.team_id and p.id = any (v_projects))),
      'faculties_participating', (select count(distinct x.faculty_id) from (
            select a.faculty_id from public.abstract_submissions a where a.id = any (v_abstracts)
            union select pf.faculty_id from public.project_faculties pf where pf.project_id = any (v_projects)) x
            where x.faculty_id = any (v_faculties)),
      'faculties_total', (select count(*) from public.faculties where is_published and id = any (v_faculties)),
      'pending_review', (select count(*) from public.abstract_submissions a where a.id = any (v_abstracts) and a.status in ('submitted', 'under_review'))
                      + (select count(*) from public.project_submissions p where p.id = any (v_projects) and p.status in ('submitted', 'under_review'))),
    'by_status', jsonb_build_object(
      'abstract', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                     from (select a.status, count(*) as n from public.abstract_submissions a where a.id = any (v_abstracts) group by a.status) s),
      'project', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                    from (select p.status, count(*) as n from public.project_submissions p where p.id = any (v_projects) group by p.status) s)),
    'by_faculty', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', f.id, 'slug', f.slug, 'name_en', f.name_en, 'name_ar', f.name_ar,
                      'short_name_en', f.short_name_en, 'short_name_ar', f.short_name_ar,
                      'abstracts', (select count(*) from public.abstract_submissions a where a.faculty_id = f.id and a.id = any (v_abstracts)),
                      'projects', (select count(*) from public.project_faculties pf where pf.faculty_id = f.id and pf.project_id = any (v_projects))
                    ) order by f.sort_order), '[]'::jsonb) from public.faculties f where f.id = any (v_faculties)),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object(
                  'day', d.day,
                  'abstracts', (select count(*) from public.abstract_submissions a where a.id = any (v_abstracts) and (a.submitted_at at time zone 'Africa/Cairo')::date = d.day),
                  'projects', (select count(*) from public.project_submissions p where p.id = any (v_projects) and (p.submitted_at at time zone 'Africa/Cairo')::date = d.day)
                ) order by d.day), '[]'::jsonb)
                from (select generate_series(((now() at time zone 'Africa/Cairo')::date - (v_days - 1)),
                                             (now() at time zone 'Africa/Cairo')::date, interval '1 day')::date as day) d),
    'recent', (select coalesce(jsonb_agg(u.r order by u.submitted_at desc), '[]'::jsonb) from (
                 select x.r, x.submitted_at from (
                   select jsonb_build_object('type', 'abstract', 'id', a.id, 'reference_code', a.reference_code,
                            'group_name', t.group_name, 'status', a.status, 'submitted_at', a.submitted_at, 'title', null) as r, a.submitted_at
                     from public.abstract_submissions a join public.teams t on t.id = a.team_id where a.id = any (v_abstracts)
                   union all
                   select jsonb_build_object('type', 'project', 'id', p.id, 'reference_code', p.reference_code,
                            'group_name', t.group_name, 'status', p.status, 'submitted_at', p.submitted_at, 'title', p.title), p.submitted_at
                     from public.project_submissions p join public.teams t on t.id = p.team_id where p.id = any (v_projects)
                 ) x order by x.submitted_at desc limit 8) u),
    'reviews', jsonb_build_object(
      'assigned', (select count(distinct (submission_type, submission_id)) from public.submission_assignments x
            where (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects))),
      'reviewed', (select count(distinct (submission_type, submission_id)) from public.submission_reviews x
            where (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects))))
  );
end;
$$;

-- What the signed-in reviewer has to do.
create or replace function public.admin_my_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_abstracts uuid[] := array(select private.visible_submissions('abstract'));
  v_projects uuid[] := array(select private.visible_submissions('project'));
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'assigned', (select count(*) from public.submission_assignments x where x.reviewer_id = auth.uid()
           and (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects))),
    'reviewed', (select count(*) from public.submission_reviews r where r.reviewer_id = auth.uid()
           and (r.submission_type = 'abstract' and r.submission_id = any (v_abstracts)
                or r.submission_type = 'project' and r.submission_id = any (v_projects))
                   and exists (select 1 from public.submission_assignments x where x.reviewer_id = r.reviewer_id
                                 and x.submission_type = r.submission_type and x.submission_id = r.submission_id)),
    'abstracts', (select count(*) from public.submission_assignments where reviewer_id = auth.uid() and submission_type = 'abstract' and submission_id = any (v_abstracts)),
    'projects', (select count(*) from public.submission_assignments where reviewer_id = auth.uid() and submission_type = 'project' and submission_id = any (v_projects)));
end;
$$;

create or replace function public.admin_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_faculties uuid[] := private.scope_faculties();
  v_abstracts uuid[] := array(select private.visible_submissions('abstract'));
  v_projects uuid[] := array(select private.visible_submissions('project'));
begin
  if not private.has_permission('reports.view') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'faculty_status', (select coalesce(jsonb_agg(jsonb_build_object(
        'faculty_id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar,
        'abstracts', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) from
                        (select a.status, count(*) n from public.abstract_submissions a where a.faculty_id = f.id and a.id = any (v_abstracts) group by a.status) s),
        'projects', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) from
                        (select p.status, count(*) n from public.project_submissions p join public.project_faculties pf on pf.project_id = p.id
                          where pf.faculty_id = f.id and p.id = any (v_projects) group by p.status) s)) order by f.sort_order), '[]'::jsonb)
        from public.faculties f where f.id = any (v_faculties)),
    'themes', (select coalesce(jsonb_agg(jsonb_build_object(
        'theme_id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar,
        'faculty_en', f.name_en, 'faculty_ar', f.name_ar, 'is_conference', th.faculty_id is null,
        'abstracts', (select count(*) from public.abstract_themes x where x.theme_id = th.id and x.abstract_id = any (v_abstracts)),
        'projects', (select count(*) from public.project_themes x where x.theme_id = th.id and x.project_id = any (v_projects)))
        order by f.sort_order nulls first, th.sort_order), '[]'::jsonb)
        from public.themes th left join public.faculties f on f.id = th.faculty_id
       where th.faculty_id = any (v_faculties)
          -- conference-wide themes: only where an older submission still has one
          or th.faculty_id is null and (exists (select 1 from public.abstract_themes x where x.theme_id = th.id and x.abstract_id = any (v_abstracts))
                                        or exists (select 1 from public.project_themes x where x.theme_id = th.id and x.project_id = any (v_projects)))),
    'languages', jsonb_build_object(
        'abstract', (select coalesce(jsonb_object_agg(locale, n), '{}'::jsonb) from (select a.locale, count(*) n from public.abstract_submissions a where a.id = any (v_abstracts) group by a.locale) x),
        'project', (select coalesce(jsonb_object_agg(locale, n), '{}'::jsonb) from (select p.locale, count(*) n from public.project_submissions p where p.id = any (v_projects) group by p.locale) x)),
    'team_sizes', (select coalesce(jsonb_agg(jsonb_build_object('size', size, 'teams', n) order by size), '[]'::jsonb)
        from (select size, count(*) n from (select count(*) size from public.team_members m
                where exists (select 1 from public.abstract_submissions a where a.team_id = m.team_id and a.id = any (v_abstracts))
                   or exists (select 1 from public.project_submissions p where p.team_id = m.team_id and p.id = any (v_projects))
                group by m.team_id) z group by size) y),
    'reviewers', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(a.full_name, a.email),
        'assigned', (select count(*) from public.submission_assignments x where x.reviewer_id = a.user_id
           and (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects))),
        'reviewed', (select count(*) from public.submission_reviews x where x.reviewer_id = a.user_id
           and (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects)))) order by coalesce(a.full_name, a.email)), '[]'::jsonb)
        from public.admin_users a where exists (select 1 from public.submission_assignments x where x.reviewer_id = a.user_id
           and (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects)))),
    'recommendations', (select coalesce(jsonb_object_agg(recommendation, n), '{}'::jsonb)
        from (select recommendation, count(*) n from public.submission_reviews x
              where (x.submission_type = 'abstract' and x.submission_id = any (v_abstracts)
                or x.submission_type = 'project' and x.submission_id = any (v_projects)) group by recommendation) r)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Function privileges (existing functions keep theirs)
-- ---------------------------------------------------------------------
revoke execute on function
  private.visible_submissions(text, uuid),
  private.scope_faculties(uuid)
from public;
