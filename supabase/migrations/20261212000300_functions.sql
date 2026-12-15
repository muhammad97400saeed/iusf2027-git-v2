-- =====================================================================
-- IUSF 2027 — Submission and administration functions
-- =====================================================================

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------

-- Word count that matches src/lib/validation/text.ts (any Unicode whitespace
-- or zero-width space separates words).
create or replace function private.word_count(p_text text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_text is null then 0
    when btrim(regexp_replace(p_text, '[[:space:]   -​    　﻿]+', ' ', 'g')) = '' then 0
    else array_length(
      regexp_split_to_array(
        btrim(regexp_replace(p_text, '[[:space:]   -​    　﻿]+', ' ', 'g')),
        ' '),
      1)
  end
$$;

create or replace function private.normalize_space(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(p_text, ''), '[[:space:]   -​    　﻿]+', ' ', 'g'))
$$;

create or replace function private.try_uuid(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

-- WhatsApp numbers: strip spaces, dashes, dots and brackets; "00" prefix -> "+".
create or replace function private.normalize_phone(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(coalesce(p_text, ''), '[[:space:]().-]', '', 'g'),
           '^00', '+')
$$;

-- Random code from an unambiguous 32-character alphabet (no 0/O/1/I).
create or replace function private.random_code(p_len integer)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea := uuid_send(gen_random_uuid());
  v_out text := '';
  i integer;
begin
  if p_len < 1 or p_len > 6 then
    raise exception 'random_code length must be 1..6';
  end if;
  for i in 0 .. p_len - 1 loop
    v_out := v_out || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_out;
end;
$$;

create or replace function private.fail(p_field text, p_code text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'field', p_field, 'code', p_code)
$$;

-- Validates the members array; returns NULL when valid or an error object.
create or replace function private.validate_members(p_members jsonb, p_min integer, p_max integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_count integer;
  v_distinct integer;
  v_leaders integer := 0;
  m jsonb;
  i integer := 0;
  v_sid text;
  v_name text;
begin
  if p_members is null or jsonb_typeof(p_members) <> 'array' then
    return private.fail('members', 'required');
  end if;
  v_count := jsonb_array_length(p_members);
  if v_count < greatest(1, coalesce(p_min, 1)) then
    return private.fail('members', 'too_few');
  end if;
  if v_count > least(50, coalesce(p_max, 50)) then
    return private.fail('members', 'too_many');
  end if;

  for m in select value from jsonb_array_elements(p_members) loop
    v_sid := btrim(coalesce(m ->> 'student_id', ''));
    v_name := private.normalize_space(m ->> 'full_name');
    if v_sid = '' then
      return private.fail('members.' || i || '.student_id', 'required');
    end if;
    if v_sid !~ '^[A-Za-z0-9._/-]{2,30}$' then
      return private.fail('members.' || i || '.student_id', 'invalid_student_id');
    end if;
    if length(v_name) < 2 then
      return private.fail('members.' || i || '.full_name', 'required');
    end if;
    if length(v_name) > 120 then
      return private.fail('members.' || i || '.full_name', 'too_long');
    end if;
    if jsonb_typeof(m -> 'is_leader') = 'boolean' and (m ->> 'is_leader')::boolean then
      v_leaders := v_leaders + 1;
    end if;
    i := i + 1;
  end loop;

  select count(distinct lower(btrim(value ->> 'student_id')))
    into v_distinct
    from jsonb_array_elements(p_members);
  if v_distinct <> v_count then
    return private.fail('members', 'duplicate_student_id');
  end if;
  if v_leaders = 0 then
    return private.fail('members', 'leader_required');
  end if;
  if v_leaders > 1 then
    return private.fail('members', 'single_leader');
  end if;
  return null;
end;
$$;

-- Validates group / supervisor / WhatsApp fields shared by both forms.
create or replace function private.validate_team_fields(p_payload jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_group text := private.normalize_space(p_payload ->> 'group_name');
  v_supervisor text := private.normalize_space(p_payload ->> 'supervisor_name');
  v_phone text := private.normalize_phone(p_payload ->> 'whatsapp');
begin
  if length(v_group) < 2 then return private.fail('group_name', 'required'); end if;
  if length(v_group) > 120 then return private.fail('group_name', 'too_long'); end if;
  if length(v_supervisor) < 2 then return private.fail('supervisor_name', 'required'); end if;
  if length(v_supervisor) > 120 then return private.fail('supervisor_name', 'too_long'); end if;
  if v_phone = '' then return private.fail('whatsapp', 'required'); end if;
  if v_phone !~ '^\+?[0-9]{8,15}$' then return private.fail('whatsapp', 'invalid_phone'); end if;
  return null;
end;
$$;

-- Inserts the team and its members; returns the team id.
create or replace function private.insert_team(p_payload jsonb)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_team uuid;
begin
  insert into public.teams (group_name, supervisor_name, whatsapp)
  values (private.normalize_space(p_payload ->> 'group_name'),
          private.normalize_space(p_payload ->> 'supervisor_name'),
          private.normalize_phone(p_payload ->> 'whatsapp'))
  returning id into v_team;

  insert into public.team_members (team_id, student_id, full_name, is_leader, position)
  select v_team,
         btrim(e.value ->> 'student_id'),
         private.normalize_space(e.value ->> 'full_name'),
         coalesce(jsonb_typeof(e.value -> 'is_leader') = 'boolean' and (e.value ->> 'is_leader')::boolean, false),
         e.ordinality::smallint
    from jsonb_array_elements(p_payload -> 'members') with ordinality as e(value, ordinality);

  return v_team;
end;
$$;

create or replace function private.members_fingerprint(p_members jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(string_agg(lower(btrim(value ->> 'student_id')), ',' order by lower(btrim(value ->> 'student_id'))), '')
    from jsonb_array_elements(p_members)
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.current_admin_role() to anon, authenticated, service_role;
grant execute on function private.is_admin() to anon, authenticated, service_role;
grant execute on function private.has_admin_role(public.admin_role[]) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- submit_abstract(payload)  — server (service_role) only
-- payload: { idempotency_key, locale, group_name, faculty_id, theme_id,
--            abstract, supervisor_name, whatsapp,
--            members: [{ student_id, full_name, is_leader }] }
-- returns: { ok: true, reference_code, id, duplicate } | { ok: false, field, code }
-- ---------------------------------------------------------------------
create or replace function public.submit_abstract(payload jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s public.site_settings%rowtype;
  v_key uuid := private.try_uuid(payload ->> 'idempotency_key');
  v_faculty uuid := private.try_uuid(payload ->> 'faculty_id');
  v_theme uuid := private.try_uuid(payload ->> 'theme_id');
  v_text text := btrim(coalesce(payload ->> 'abstract', ''));
  v_locale text := coalesce(nullif(payload ->> 'locale', ''), 'en');
  v_words integer;
  v_err jsonb;
  v_hash text;
  v_existing text;
  v_team uuid;
  v_ref text;
  v_id uuid;
  v_constraint text;
  attempt integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return private.fail('form', 'invalid_payload');
  end if;
  if v_key is null then
    return private.fail('form', 'invalid_payload');
  end if;

  -- Idempotent replay: same form session -> same reference.
  select a.reference_code into v_existing
    from public.abstract_submissions a where a.idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing);
  end if;

  select * into s from public.site_settings where id = 1;
  if not found or not s.submissions_open then
    return private.fail('form', 'submissions_closed');
  end if;
  if s.abstract_deadline is not null and now() > s.abstract_deadline then
    return private.fail('form', 'deadline_passed');
  end if;
  if v_locale not in ('en', 'ar') then
    v_locale := 'en';
  end if;

  v_err := private.validate_team_fields(payload);
  if v_err is not null then return v_err; end if;

  if v_faculty is null then
    return private.fail('faculty_id', 'required');
  end if;
  if not exists (select 1 from public.faculties f where f.id = v_faculty and f.is_published) then
    return private.fail('faculty_id', 'invalid_faculty');
  end if;

  if v_theme is null then
    return private.fail('theme_id', 'required');
  end if;
  if not exists (
    select 1 from public.themes t
     where t.id = v_theme and t.is_published
       and (t.faculty_id is null or t.faculty_id = v_faculty)
  ) then
    return private.fail('theme_id', 'invalid_theme');
  end if;

  v_words := private.word_count(v_text);
  if v_words = 0 then
    return private.fail('abstract', 'required');
  end if;
  if v_words < 10 then
    return private.fail('abstract', 'too_short');
  end if;
  if v_words > s.abstract_word_limit then
    return private.fail('abstract', 'word_limit');
  end if;

  v_err := private.validate_members(payload -> 'members', s.min_team_members, s.max_team_members);
  if v_err is not null then return v_err; end if;

  v_hash := encode(sha256(convert_to(
              lower(private.normalize_space(payload ->> 'group_name')) || '|' ||
              v_faculty::text || '|' ||
              private.members_fingerprint(payload -> 'members') || '|' ||
              lower(private.normalize_space(v_text)), 'UTF8')), 'hex');

  select a.reference_code into v_existing
    from public.abstract_submissions a where a.content_hash = v_hash;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing);
  end if;

  for attempt in 1 .. 6 loop
    begin
      v_ref := 'IUSF27-A-' || private.random_code(6);
      v_team := private.insert_team(payload);
      insert into public.abstract_submissions
        (reference_code, team_id, faculty_id, theme_id, abstract_text, word_count,
         locale, idempotency_key, content_hash)
      values
        (v_ref, v_team, v_faculty, v_theme, v_text, v_words,
         v_locale, v_key, v_hash)
      returning id into v_id;

      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status, note)
      values ('abstract', v_id, null, 'submitted', null);

      return jsonb_build_object('ok', true, 'duplicate', false, 'reference_code', v_ref, 'id', v_id);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'abstract_submissions_reference_code_key' then
        continue; -- extremely rare collision: try a new code
      elsif v_constraint in ('abstract_submissions_content_hash_key', 'abstract_submissions_idempotency_key_key') then
        select a.reference_code into v_existing
          from public.abstract_submissions a
         where a.content_hash = v_hash or a.idempotency_key = v_key
         limit 1;
        return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing);
      else
        raise;
      end if;
    end;
  end loop;

  return private.fail('form', 'reference_generation_failed');
end;
$$;

-- ---------------------------------------------------------------------
-- submit_project(payload) — server (service_role) only
-- payload: { idempotency_key, locale, group_name, faculty_ids: [uuid],
--            theme_id, title, description, video_url, github_url,
--            supervisor_name, whatsapp, members: [...] }
-- ---------------------------------------------------------------------
create or replace function public.submit_project(payload jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s public.site_settings%rowtype;
  v_key uuid := private.try_uuid(payload ->> 'idempotency_key');
  v_theme uuid := private.try_uuid(payload ->> 'theme_id');
  v_title text := private.normalize_space(payload ->> 'title');
  v_text text := btrim(coalesce(payload ->> 'description', ''));
  v_video text := nullif(btrim(coalesce(payload ->> 'video_url', '')), '');
  v_github text := nullif(btrim(coalesce(payload ->> 'github_url', '')), '');
  v_locale text := coalesce(nullif(payload ->> 'locale', ''), 'en');
  v_faculties uuid[];
  v_raw_count integer;
  v_words integer;
  v_err jsonb;
  v_hash text;
  v_existing text;
  v_team uuid;
  v_ref text;
  v_id uuid;
  v_constraint text;
  attempt integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' or v_key is null then
    return private.fail('form', 'invalid_payload');
  end if;

  select p.reference_code into v_existing
    from public.project_submissions p where p.idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing);
  end if;

  select * into s from public.site_settings where id = 1;
  if not found or not s.submissions_open then
    return private.fail('form', 'submissions_closed');
  end if;
  if coalesce(s.project_deadline, s.abstract_deadline) is not null
     and now() > coalesce(s.project_deadline, s.abstract_deadline) then
    return private.fail('form', 'deadline_passed');
  end if;
  if v_locale not in ('en', 'ar') then
    v_locale := 'en';
  end if;

  v_err := private.validate_team_fields(payload);
  if v_err is not null then return v_err; end if;

  -- Faculties: one or more distinct, valid, published faculties.
  if jsonb_typeof(payload -> 'faculty_ids') <> 'array' or jsonb_array_length(payload -> 'faculty_ids') = 0 then
    return private.fail('faculty_ids', 'required');
  end if;
  select count(*), array_agg(distinct private.try_uuid(value)) filter (where private.try_uuid(value) is not null)
    into v_raw_count, v_faculties
    from jsonb_array_elements_text(payload -> 'faculty_ids');
  if v_faculties is null or cardinality(v_faculties) <> v_raw_count then
    return private.fail('faculty_ids', 'invalid_faculty');
  end if;
  if (select count(*) from public.faculties f where f.id = any (v_faculties) and f.is_published) <> cardinality(v_faculties) then
    return private.fail('faculty_ids', 'invalid_faculty');
  end if;

  if v_theme is null then
    return private.fail('theme_id', 'required');
  end if;
  if not exists (
    select 1 from public.themes t
     where t.id = v_theme and t.is_published
       and (t.faculty_id is null or t.faculty_id = any (v_faculties))
  ) then
    return private.fail('theme_id', 'invalid_theme');
  end if;

  if length(v_title) < 3 then return private.fail('title', 'required'); end if;
  if length(v_title) > 200 then return private.fail('title', 'too_long'); end if;

  v_words := private.word_count(v_text);
  if v_words = 0 then return private.fail('description', 'required'); end if;
  if v_words < 10 then return private.fail('description', 'too_short'); end if;
  if v_words > s.project_word_limit then return private.fail('description', 'word_limit'); end if;

  if v_video is null and s.require_video_url then
    return private.fail('video_url', 'required');
  end if;
  if v_video is not null and (v_video !~* '^https?://[^\s/$.?#][^\s]*$' or length(v_video) > 500) then
    return private.fail('video_url', 'invalid_url');
  end if;

  if v_github is null and s.require_github_url then
    return private.fail('github_url', 'required');
  end if;
  if v_github is not null then
    v_github := regexp_replace(regexp_replace(v_github, '/+$', ''), '\.git$', '');
    if v_github !~* '^https://(www\.)?github\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$' then
      return private.fail('github_url', 'invalid_github');
    end if;
  end if;

  v_err := private.validate_members(payload -> 'members', s.min_team_members, s.max_team_members);
  if v_err is not null then return v_err; end if;

  v_hash := encode(sha256(convert_to(
              lower(private.normalize_space(payload ->> 'group_name')) || '|' ||
              (select string_agg(x::text, ',' order by x::text) from unnest(v_faculties) as x) || '|' ||
              private.members_fingerprint(payload -> 'members') || '|' ||
              lower(v_title) || '|' ||
              lower(private.normalize_space(v_text)), 'UTF8')), 'hex');

  select p.reference_code into v_existing
    from public.project_submissions p where p.content_hash = v_hash;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing);
  end if;

  for attempt in 1 .. 6 loop
    begin
      v_ref := 'IUSF27-P-' || private.random_code(6);
      v_team := private.insert_team(payload);
      insert into public.project_submissions
        (reference_code, team_id, theme_id, title, description, word_count,
         video_url, github_url, locale, idempotency_key, content_hash)
      values
        (v_ref, v_team, v_theme, v_title, v_text, v_words,
         v_video, v_github, v_locale, v_key, v_hash)
      returning id into v_id;

      insert into public.project_faculties (project_id, faculty_id)
      select v_id, x from unnest(v_faculties) as x;

      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status, note)
      values ('project', v_id, null, 'submitted', null);

      return jsonb_build_object('ok', true, 'duplicate', false, 'reference_code', v_ref, 'id', v_id);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'project_submissions_reference_code_key' then
        continue;
      elsif v_constraint in ('project_submissions_content_hash_key', 'project_submissions_idempotency_key_key') then
        select p.reference_code into v_existing
          from public.project_submissions p
         where p.content_hash = v_hash or p.idempotency_key = v_key
         limit 1;
        return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing);
      else
        raise;
      end if;
    end;
  end loop;

  return private.fail('form', 'reference_generation_failed');
end;
$$;

-- ---------------------------------------------------------------------
-- Fixed-window rate limiter — server (service_role) only.
-- Returns true while the caller is within p_max hits per window.
-- ---------------------------------------------------------------------
create or replace function public.check_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_bucket timestamptz := to_timestamp(floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1));
  v_hits integer;
begin
  if p_key is null or length(p_key) > 200 then
    return false;
  end if;
  insert into private.rate_limit_hits as r (key, bucket, hits)
  values (p_key, v_bucket, 1)
  on conflict (key, bucket) do update set hits = r.hits + 1
  returning r.hits into v_hits;

  if random() < 0.02 then
    delete from private.rate_limit_hits where bucket < now() - interval '1 day';
  end if;

  return v_hits <= p_max;
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: list / search submissions with filters and paging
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
  p_full     boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 5000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_rows jsonb;
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_type = 'abstract' then
    with base as (
      select a.*, t.group_name, t.supervisor_name, t.whatsapp
        from public.abstract_submissions a
        join public.teams t on t.id = a.team_id
       where (p_faculty is null or a.faculty_id = p_faculty)
         and (p_theme is null or a.theme_id = p_theme)
         and (p_status is null or a.status = p_status)
         and (v_q is null
              or position(v_q in lower(a.reference_code)) > 0
              or position(v_q in lower(t.group_name)) > 0
              or position(v_q in lower(t.supervisor_name)) > 0
              or position(v_q in t.whatsapp) > 0
              or exists (select 1 from public.team_members m
                          where m.team_id = a.team_id
                            and (position(v_q in lower(m.student_id)) > 0
                                 or position(v_q in lower(m.full_name)) > 0)))
    ), counted as (
      select count(*)::int as n from base
    ), page as (
      select b.* from base b
       order by
         case when p_sort = 'oldest' then b.submitted_at end asc,
         case when p_sort = 'group' then lower(b.group_name) end asc,
         case when p_sort = 'status' then b.status::text end asc,
         b.submitted_at desc
       limit v_limit offset v_offset
    )
    select (select n from counted),
           coalesce(jsonb_agg(
             jsonb_build_object(
               'id', p.id,
               'type', 'abstract',
               'reference_code', p.reference_code,
               'status', p.status,
               'submitted_at', p.submitted_at,
               'group_name', p.group_name,
               'supervisor_name', p.supervisor_name,
               'whatsapp', p.whatsapp,
               'word_count', p.word_count,
               'locale', p.locale,
               'faculties', jsonb_build_array(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar)),
               'theme', jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null),
               'leader', (select jsonb_build_object('student_id', m.student_id, 'full_name', m.full_name)
                            from public.team_members m where m.team_id = p.team_id and m.is_leader),
               'member_count', (select count(*) from public.team_members m where m.team_id = p.team_id),
               'members', case when p_full then
                   (select jsonb_agg(jsonb_build_object('student_id', m.student_id, 'full_name', m.full_name, 'is_leader', m.is_leader) order by m.position)
                      from public.team_members m where m.team_id = p.team_id)
                 else null end,
               'text', case when p_full then p.abstract_text else null end,
               'admin_notes', case when p_full then p.admin_notes else null end
             )
             order by
               case when p_sort = 'oldest' then p.submitted_at end asc,
               case when p_sort = 'group' then lower(p.group_name) end asc,
               case when p_sort = 'status' then p.status::text end asc,
               p.submitted_at desc
           ), '[]'::jsonb)
      into v_total, v_rows
      from page p
      join public.faculties f on f.id = p.faculty_id
      join public.themes th on th.id = p.theme_id;

  elsif p_type = 'project' then
    with base as (
      select ps.*, t.group_name, t.supervisor_name, t.whatsapp
        from public.project_submissions ps
        join public.teams t on t.id = ps.team_id
       where (p_faculty is null or exists (select 1 from public.project_faculties pf
                                            where pf.project_id = ps.id and pf.faculty_id = p_faculty))
         and (p_theme is null or ps.theme_id = p_theme)
         and (p_status is null or ps.status = p_status)
         and (v_q is null
              or position(v_q in lower(ps.reference_code)) > 0
              or position(v_q in lower(ps.title)) > 0
              or position(v_q in lower(t.group_name)) > 0
              or position(v_q in lower(t.supervisor_name)) > 0
              or position(v_q in t.whatsapp) > 0
              or exists (select 1 from public.team_members m
                          where m.team_id = ps.team_id
                            and (position(v_q in lower(m.student_id)) > 0
                                 or position(v_q in lower(m.full_name)) > 0)))
    ), counted as (
      select count(*)::int as n from base
    ), page as (
      select b.* from base b
       order by
         case when p_sort = 'oldest' then b.submitted_at end asc,
         case when p_sort = 'group' then lower(b.group_name) end asc,
         case when p_sort = 'status' then b.status::text end asc,
         b.submitted_at desc
       limit v_limit offset v_offset
    )
    select (select n from counted),
           coalesce(jsonb_agg(
             jsonb_build_object(
               'id', p.id,
               'type', 'project',
               'reference_code', p.reference_code,
               'status', p.status,
               'submitted_at', p.submitted_at,
               'group_name', p.group_name,
               'supervisor_name', p.supervisor_name,
               'whatsapp', p.whatsapp,
               'word_count', p.word_count,
               'locale', p.locale,
               'title', p.title,
               'video_url', p.video_url,
               'github_url', p.github_url,
               'faculties', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar) order by f.sort_order), '[]'::jsonb)
                               from public.project_faculties pf join public.faculties f on f.id = pf.faculty_id
                              where pf.project_id = p.id),
               'theme', jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null),
               'leader', (select jsonb_build_object('student_id', m.student_id, 'full_name', m.full_name)
                            from public.team_members m where m.team_id = p.team_id and m.is_leader),
               'member_count', (select count(*) from public.team_members m where m.team_id = p.team_id),
               'members', case when p_full then
                   (select jsonb_agg(jsonb_build_object('student_id', m.student_id, 'full_name', m.full_name, 'is_leader', m.is_leader) order by m.position)
                      from public.team_members m where m.team_id = p.team_id)
                 else null end,
               'text', case when p_full then p.description else null end,
               'admin_notes', case when p_full then p.admin_notes else null end
             )
             order by
               case when p_sort = 'oldest' then p.submitted_at end asc,
               case when p_sort = 'group' then lower(p.group_name) end asc,
               case when p_sort = 'status' then p.status::text end asc,
               p.submitted_at desc
           ), '[]'::jsonb)
      into v_total, v_rows
      from page p
      join public.themes th on th.id = p.theme_id;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;

  return jsonb_build_object('total', coalesce(v_total, 0), 'rows', coalesce(v_rows, '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: full details of one submission (team, links, history)
-- ---------------------------------------------------------------------
create or replace function public.admin_get_submission(p_type text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_team uuid;
  v_out jsonb;
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_type = 'abstract' then
    select a.team_id,
           jsonb_build_object(
             'id', a.id, 'type', 'abstract', 'reference_code', a.reference_code,
             'status', a.status, 'submitted_at', a.submitted_at, 'updated_at', a.updated_at,
             'text', a.abstract_text, 'word_count', a.word_count, 'locale', a.locale,
             'admin_notes', a.admin_notes,
             'faculties', jsonb_build_array(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar, 'slug', f.slug)),
             'theme', jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null)
           )
      into v_team, v_out
      from public.abstract_submissions a
      join public.faculties f on f.id = a.faculty_id
      join public.themes th on th.id = a.theme_id
     where a.id = p_id;
  elsif p_type = 'project' then
    select p.team_id,
           jsonb_build_object(
             'id', p.id, 'type', 'project', 'reference_code', p.reference_code,
             'status', p.status, 'submitted_at', p.submitted_at, 'updated_at', p.updated_at,
             'title', p.title, 'text', p.description, 'word_count', p.word_count, 'locale', p.locale,
             'video_url', p.video_url, 'github_url', p.github_url, 'admin_notes', p.admin_notes,
             'faculties', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar, 'slug', f.slug) order by f.sort_order), '[]'::jsonb)
                             from public.project_faculties pf join public.faculties f on f.id = pf.faculty_id
                            where pf.project_id = p.id),
             'theme', jsonb_build_object('id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar, 'is_conference', th.faculty_id is null)
           )
      into v_team, v_out
      from public.project_submissions p
      join public.themes th on th.id = p.theme_id
     where p.id = p_id;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;

  if v_out is null then
    return null;
  end if;

  return v_out || jsonb_build_object(
    'team', (select jsonb_build_object('group_name', t.group_name, 'supervisor_name', t.supervisor_name, 'whatsapp', t.whatsapp)
               from public.teams t where t.id = v_team),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('student_id', m.student_id, 'full_name', m.full_name, 'is_leader', m.is_leader) order by m.position), '[]'::jsonb)
                  from public.team_members m where m.team_id = v_team),
    'history', (select coalesce(jsonb_agg(jsonb_build_object(
                    'from_status', h.from_status, 'to_status', h.to_status, 'note', h.note,
                    'changed_at', h.changed_at, 'changed_by', coalesce(au.full_name, au.email)) order by h.changed_at desc, h.id desc), '[]'::jsonb)
                  from public.submission_status_history h
                  left join public.admin_users au on au.user_id = h.changed_by
                 where h.submission_type = p_type and h.submission_id = p_id)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: change review status (bulk) with optional note
-- ---------------------------------------------------------------------
create or replace function public.admin_set_status(
  p_type   text,
  p_ids    uuid[],
  p_status public.submission_status,
  p_note   text default null
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  if v_note is not null and length(v_note) > 2000 then
    raise exception 'note too long' using errcode = '22001';
  end if;

  if p_type = 'abstract' then
    with changed as (
      select a.id, a.status as old_status from public.abstract_submissions a
       where a.id = any (p_ids) and a.status is distinct from p_status
       for update
    ), upd as (
      update public.abstract_submissions a
         set status = p_status, status_changed_at = now(), status_changed_by = auth.uid()
        from changed c where a.id = c.id
      returning a.id, c.old_status
    ), hist as (
      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status, note, changed_by)
      select 'abstract', u.id, u.old_status, p_status, v_note, auth.uid() from upd u
      returning 1
    )
    select count(*) into v_count from hist;
  elsif p_type = 'project' then
    with changed as (
      select p.id, p.status as old_status from public.project_submissions p
       where p.id = any (p_ids) and p.status is distinct from p_status
       for update
    ), upd as (
      update public.project_submissions p
         set status = p_status, status_changed_at = now(), status_changed_by = auth.uid()
        from changed c where p.id = c.id
      returning p.id, c.old_status
    ), hist as (
      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status, note, changed_by)
      select 'project', u.id, u.old_status, p_status, v_note, auth.uid() from upd u
      returning 1
    )
    select count(*) into v_count from hist;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;
  return v_count;
end;
$$;

-- Admin: private reviewer notes on a submission.
create or replace function public.admin_set_notes(p_type text, p_id uuid, p_notes text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_notes is not null and length(v_notes) > 5000 then
    raise exception 'notes too long' using errcode = '22001';
  end if;
  if p_type = 'abstract' then
    update public.abstract_submissions set admin_notes = v_notes where id = p_id;
  elsif p_type = 'project' then
    update public.project_submissions set admin_notes = v_notes where id = p_id;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;
  return found;
end;
$$;

-- Admin (super_admin only): permanently delete a submission, e.g. spam.
create or replace function public.admin_delete_submission(p_type text, p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_team uuid;
begin
  if not private.has_admin_role('super_admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_type = 'abstract' then
    delete from public.abstract_submissions where id = p_id returning team_id into v_team;
  elsif p_type = 'project' then
    delete from public.project_submissions where id = p_id returning team_id into v_team;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;
  if v_team is null then
    return false;
  end if;
  delete from public.teams where id = v_team;
  delete from public.submission_status_history where submission_type = p_type and submission_id = p_id;
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: dashboard statistics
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
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'totals', jsonb_build_object(
      'abstracts', (select count(*) from public.abstract_submissions),
      'projects', (select count(*) from public.project_submissions),
      'teams', (select count(*) from public.teams t
                 where exists (select 1 from public.abstract_submissions a where a.team_id = t.id)
                    or exists (select 1 from public.project_submissions p where p.team_id = t.id)),
      'students', (select count(distinct lower(m.student_id)) from public.team_members m),
      'faculties_participating', (select count(distinct x.faculty_id) from (
            select faculty_id from public.abstract_submissions
            union select faculty_id from public.project_faculties) x),
      'faculties_total', (select count(*) from public.faculties where is_published),
      'pending_review', (select count(*) from public.abstract_submissions where status in ('submitted', 'under_review'))
                      + (select count(*) from public.project_submissions where status in ('submitted', 'under_review'))
    ),
    'by_status', jsonb_build_object(
      'abstract', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                     from (select status, count(*) as n from public.abstract_submissions group by status) s),
      'project', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                    from (select status, count(*) as n from public.project_submissions group by status) s)
    ),
    'by_faculty', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', f.id, 'slug', f.slug, 'name_en', f.name_en, 'name_ar', f.name_ar,
                      'short_name_en', f.short_name_en, 'short_name_ar', f.short_name_ar,
                      'abstracts', (select count(*) from public.abstract_submissions a where a.faculty_id = f.id),
                      'projects', (select count(*) from public.project_faculties pf where pf.faculty_id = f.id)
                    ) order by f.sort_order), '[]'::jsonb)
                     from public.faculties f),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object(
                  'day', d.day,
                  'abstracts', (select count(*) from public.abstract_submissions a
                                 where (a.submitted_at at time zone 'Africa/Cairo')::date = d.day),
                  'projects', (select count(*) from public.project_submissions p
                                where (p.submitted_at at time zone 'Africa/Cairo')::date = d.day)
                ) order by d.day), '[]'::jsonb)
                from (select generate_series(
                        ((now() at time zone 'Africa/Cairo')::date - (v_days - 1)),
                        (now() at time zone 'Africa/Cairo')::date,
                        interval '1 day')::date as day) d),
    'recent', (select coalesce(jsonb_agg(u.r order by u.submitted_at desc), '[]'::jsonb)
                 from (
                   select x.r, x.submitted_at from (
                     select * from (
                       select jsonb_build_object('type', 'abstract', 'id', a.id, 'reference_code', a.reference_code,
                                'group_name', t.group_name, 'status', a.status, 'submitted_at', a.submitted_at,
                                'title', null) as r,
                              a.submitted_at
                         from public.abstract_submissions a join public.teams t on t.id = a.team_id
                        order by a.submitted_at desc limit 8) x1
                     union all
                     select * from (
                       select jsonb_build_object('type', 'project', 'id', p.id, 'reference_code', p.reference_code,
                                'group_name', t.group_name, 'status', p.status, 'submitted_at', p.submitted_at,
                                'title', p.title) as r,
                              p.submitted_at
                         from public.project_submissions p join public.teams t on t.id = p.team_id
                        order by p.submitted_at desc limit 8) x2
                   ) x
                   order by x.submitted_at desc
                   limit 8
                 ) u)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Function privileges (Supabase grants EXECUTE to anon/authenticated by
-- default — revoke and grant precisely).
-- ---------------------------------------------------------------------
revoke execute on function public.submit_abstract(jsonb) from public, anon, authenticated;
revoke execute on function public.submit_project(jsonb) from public, anon, authenticated;
revoke execute on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.submit_abstract(jsonb) to service_role;
grant execute on function public.submit_project(jsonb) to service_role;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

revoke execute on function public.admin_list_submissions(text, text, uuid, uuid, public.submission_status, text, integer, integer, boolean) from public, anon;
revoke execute on function public.admin_get_submission(text, uuid) from public, anon;
revoke execute on function public.admin_set_status(text, uuid[], public.submission_status, text) from public, anon;
revoke execute on function public.admin_set_notes(text, uuid, text) from public, anon;
revoke execute on function public.admin_delete_submission(text, uuid) from public, anon;
revoke execute on function public.admin_dashboard_stats(integer) from public, anon;
grant execute on function public.admin_list_submissions(text, text, uuid, uuid, public.submission_status, text, integer, integer, boolean) to authenticated, service_role;
grant execute on function public.admin_get_submission(text, uuid) to authenticated, service_role;
grant execute on function public.admin_set_status(text, uuid[], public.submission_status, text) to authenticated, service_role;
grant execute on function public.admin_set_notes(text, uuid, text) to authenticated, service_role;
grant execute on function public.admin_delete_submission(text, uuid) to authenticated, service_role;
grant execute on function public.admin_dashboard_stats(integer) to authenticated, service_role;
