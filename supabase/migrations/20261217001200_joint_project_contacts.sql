-- =====================================================================
-- IUSF 2027 — Joint projects show student IDs and WhatsApp numbers
--   Admins who may view submissions (submissions.view_all) see the full
--   contact data of the joint projects visible to them, also without the
--   permission submissions.view_contact: the faculties have to reach the team.
--   Without that permission it stays partly hidden in abstracts and in
--   projects of one faculty, and everywhere for reviewers.
-- Who sees which submission does not change (private.visible_submissions).
-- Two functions; no table, row, policy or right changes.
-- Idempotent: safe to run more than once.
-- =====================================================================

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
  v_masked boolean;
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
    select s.*, t.group_name, t.supervisor_name, t.whatsapp, c.contact
      from subs s join public.teams t on t.id = s.team_id
      -- full contact data: by permission, or in a joint project for everyone who views it without an assignment
      cross join lateral (select v_contact or (v_all and s.type = 'project' and cardinality(s.faculty_ids) > 1) as contact) c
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
            or (c.contact and position(v_q in t.whatsapp) > 0)
            or exists (select 1 from public.team_members m
                        where m.team_id = s.team_id
                          and (position(v_q in lower(m.full_name)) > 0
                               or (c.contact and position(v_q in lower(m.student_id)) > 0))))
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
           'whatsapp', case when p.contact then p.whatsapp else private.mask_phone(p.whatsapp) end,
           'word_count', p.word_count, 'locale', p.locale, 'title', p.title,
           'video_url', p.video_url, 'github_url', p.github_url,
           'faculties', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar) order by f.sort_order), '[]'::jsonb)
                           from public.faculties f where f.id = any (p.faculty_ids)),
           'theme', (select jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null)
                       from public.themes th where th.id = p.theme_id),
           'themes', private.submission_themes(p.type, p.id),
           'leader', (select jsonb_build_object('student_id', case when p.contact then m.student_id else private.mask_id(m.student_id) end, 'full_name', m.full_name)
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
               (select jsonb_agg(jsonb_build_object('student_id', case when p.contact then m.student_id else private.mask_id(m.student_id) end,
                                                    'full_name', m.full_name, 'is_leader', m.is_leader) order by m.position)
                  from public.team_members m where m.team_id = p.team_id) end,
           'text', case when p_full then p.body end,
           'admin_notes', case when p_full and v_all then p.admin_notes end,
           'team_message', case when p_full then p.team_message end
         ) order by p.rn), '[]'::jsonb),
         coalesce(bool_or(not p.contact), false)
    into v_total, v_rows, v_masked
    from page p
   where p.rn > v_offset and p.rn <= v_offset + v_limit;

  return jsonb_build_object('total', coalesce(v_total, 0), 'rows', coalesce(v_rows, '[]'::jsonb), 'masked', v_masked, 'scope', v_scope);
end;
$$;

create or replace function public.admin_get_submission(p_type text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_contact boolean := private.has_permission('submissions.view_contact');
  v_all_reviews boolean := private.has_any_permission('submissions.view_all', 'submissions.assign', 'submissions.decide');
  v_out jsonb;
  v_team uuid;
begin
  if p_type not in ('abstract', 'project') then raise exception 'invalid submission type' using errcode = '22023'; end if;
  if not private.can_view_submission(p_type, p_id) then
    if private.is_admin() then return null; end if;
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- A joint project shows full contact data to everyone who views it without an assignment.
  v_contact := v_contact or (p_type = 'project' and private.has_permission('submissions.view_all')
                             and (select count(*) from public.project_faculties pf where pf.project_id = p_id) > 1);

  select s.team_id, jsonb_build_object(
           'id', s.id, 'type', p_type, 'reference_code', s.reference_code, 'status', s.status,
           'submitted_at', s.submitted_at, 'updated_at', s.updated_at, 'title', s.title, 'text', s.body,
           'word_count', s.word_count, 'locale', s.locale, 'video_url', s.video_url, 'github_url', s.github_url,
           'admin_notes', case when private.has_any_permission('submissions.view_all', 'submissions.notes') then s.admin_notes end,
           'team_message', s.team_message,
           'faculties', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar, 'slug', f.slug) order by f.sort_order), '[]'::jsonb)
                           from public.faculties f where f.id = any (s.faculty_ids)),
           'themes', private.submission_themes(p_type, p_id),
           'theme', (select jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null)
                       from public.themes th where th.id = s.theme_id))
    into v_team, v_out
    from (
      select a.id, a.reference_code, a.status, a.submitted_at, a.updated_at, null::text as title, a.abstract_text as body,
             a.word_count, a.locale, null::text as video_url, null::text as github_url, a.admin_notes, a.team_message,
             a.team_id, a.theme_id, array[a.faculty_id] as faculty_ids
        from public.abstract_submissions a where p_type = 'abstract' and a.id = p_id
      union all
      select p.id, p.reference_code, p.status, p.submitted_at, p.updated_at, p.title, p.description,
             p.word_count, p.locale, p.video_url, p.github_url, p.admin_notes, p.team_message,
             p.team_id, p.theme_id, array(select pf.faculty_id from public.project_faculties pf where pf.project_id = p.id)
        from public.project_submissions p where p_type = 'project' and p.id = p_id
    ) s;

  if v_out is null then return null; end if;

  return v_out || jsonb_build_object(
    'contact_masked', not v_contact,
    'team', (select jsonb_build_object('group_name', t.group_name, 'supervisor_name', t.supervisor_name,
                                       'whatsapp', case when v_contact then t.whatsapp else private.mask_phone(t.whatsapp) end)
               from public.teams t where t.id = v_team),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('student_id', case when v_contact then m.student_id else private.mask_id(m.student_id) end,
                                                             'full_name', m.full_name, 'is_leader', m.is_leader) order by m.position), '[]'::jsonb)
                  from public.team_members m where m.team_id = v_team),
    'assignments', (select coalesce(jsonb_agg(jsonb_build_object('reviewer_id', x.reviewer_id, 'name', coalesce(au.full_name, au.email),
                                                                 'email', au.email, 'assigned_at', x.assigned_at) order by x.assigned_at), '[]'::jsonb)
                      from public.submission_assignments x join public.admin_users au on au.user_id = x.reviewer_id
                     where x.submission_type = p_type and x.submission_id = p_id),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('reviewer_id', r.reviewer_id, 'reviewer', coalesce(au.full_name, au.email),
                                                             'recommendation', r.recommendation, 'score', r.score, 'comments', r.comments,
                                                             'updated_at', r.updated_at) order by r.updated_at desc), '[]'::jsonb)
                  from public.submission_reviews r join public.admin_users au on au.user_id = r.reviewer_id
                 where r.submission_type = p_type and r.submission_id = p_id
                   and (v_all_reviews or r.reviewer_id = auth.uid())),
    'assigned_to_me', private.is_assigned(p_type, p_id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object(
                    'from_status', h.from_status, 'to_status', h.to_status, 'note', h.note,
                    'changed_at', h.changed_at, 'changed_by', coalesce(au.full_name, au.email)) order by h.changed_at desc, h.id desc), '[]'::jsonb)
                  from public.submission_status_history h left join public.admin_users au on au.user_id = h.changed_by
                 where h.submission_type = p_type and h.submission_id = p_id)
  );
end;
$$;
