-- =====================================================================
-- IUSF 2027 — Several themes per submission, access by faculty
--   • abstract_themes / project_themes: a submission has one or more themes,
--     each of them a theme of (one of) its faculties
--   • admin_users.assigned_faculty_id: the faculty an admin belongs to
--     (information only, gives no access)
--   • admin_user_faculties: the faculties whose submissions an admin may see.
--     Super admins see all; everyone else only these, in every admin_* function
--   • Admins cannot change their own role, status or faculties
-- theme_id of both submission tables stays and holds the first of the themes.
-- The submit functions still accept a single theme_id, and the read functions
-- still return "theme" besides "themes", so that the website can be updated
-- after the database.
-- Idempotent: safe to run more than once.
-- =====================================================================

-- No submission may arrive between the copy of the themes and the new checks.
do $$ begin
  lock table public.abstract_submissions, public.project_submissions in share row exclusive mode;
end $$;

-- ---------------------------------------------------------------------
-- 1. Themes of a submission
-- ---------------------------------------------------------------------
create table if not exists public.abstract_themes (
  abstract_id uuid not null references public.abstract_submissions (id) on delete cascade,
  theme_id    uuid not null references public.themes (id) on delete restrict,
  primary key (abstract_id, theme_id)
);
create index if not exists abstract_themes_theme_idx on public.abstract_themes (theme_id);

create table if not exists public.project_themes (
  project_id uuid not null references public.project_submissions (id) on delete cascade,
  theme_id   uuid not null references public.themes (id) on delete restrict,
  primary key (project_id, theme_id)
);
create index if not exists project_themes_theme_idx on public.project_themes (theme_id);

-- Submissions from before this migration keep the theme they were sent with.
insert into public.abstract_themes (abstract_id, theme_id)
select a.id, a.theme_id from public.abstract_submissions a
 where not exists (select 1 from public.abstract_themes x where x.abstract_id = a.id);
insert into public.project_themes (project_id, theme_id)
select p.id, p.theme_id from public.project_submissions p
 where not exists (select 1 from public.project_themes x where x.project_id = p.id);

-- ---------------------------------------------------------------------
-- 2. Faculties of an admin
-- ---------------------------------------------------------------------
alter table public.admin_users add column if not exists assigned_faculty_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'admin_users_assigned_faculty_id_fkey') then
    alter table public.admin_users add constraint admin_users_assigned_faculty_id_fkey
      foreign key (assigned_faculty_id) references public.faculties (id) on delete set null;
  end if;
end $$;
create index if not exists admin_users_assigned_faculty_idx on public.admin_users (assigned_faculty_id) where assigned_faculty_id is not null;

create table if not exists public.admin_user_faculties (
  user_id    uuid not null references public.admin_users (user_id) on delete cascade,
  faculty_id uuid not null references public.faculties (id) on delete cascade,
  granted_by uuid,
  granted_at timestamptz not null default now(),
  primary key (user_id, faculty_id)
);
create index if not exists admin_user_faculties_faculty_idx on public.admin_user_faculties (faculty_id);

-- ---------------------------------------------------------------------
-- 3. Row Level Security and rights
-- ---------------------------------------------------------------------
-- Like the other submission tables: no rights and no policies for visitors and
-- signed-in users. Submissions are reached only through the functions below.
alter table public.abstract_themes enable row level security;
alter table public.project_themes enable row level security;
alter table public.admin_user_faculties enable row level security;
revoke all on public.abstract_themes, public.project_themes, public.admin_user_faculties from anon, authenticated;
grant all on public.abstract_themes, public.project_themes, public.admin_user_faculties to service_role;

-- Written only by admin_save_user(), which checks the caller and keeps a record.
grant select on public.admin_user_faculties to authenticated;
drop policy if exists "admin faculties: read self or super admin" on public.admin_user_faculties;
create policy "admin faculties: read self or super admin" on public.admin_user_faculties for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.manage')));

-- ---------------------------------------------------------------------
-- 4. Integrity checks
-- ---------------------------------------------------------------------
-- The theme must be one of the abstract's faculty. Conference-wide themes can
-- no longer be chosen; a submission that has one keeps it.
create or replace function private.assert_abstract_theme()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.themes t where t.id = new.theme_id and t.faculty_id = new.faculty_id) then
    raise exception 'theme % does not belong to faculty %', new.theme_id, new.faculty_id using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Checked at commit: at least one theme, all of the abstract's faculty, theme_id among them.
create or replace function private.assert_abstract_themes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_abstract record;
begin
  if tg_table_name = 'abstract_submissions' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.abstract_id;
  else
    v_id := new.abstract_id;
  end if;
  select a.faculty_id, a.theme_id into v_abstract from public.abstract_submissions a where a.id = v_id;
  if not found then return null; end if; -- the abstract itself was deleted

  if not exists (select 1 from public.abstract_themes x where x.abstract_id = v_id and x.theme_id = v_abstract.theme_id) then
    raise exception 'abstract % must have at least one theme, its main theme included', v_id using errcode = '23514';
  end if;
  if exists (select 1 from public.abstract_themes x join public.themes t on t.id = x.theme_id
              where x.abstract_id = v_id and t.faculty_id is distinct from v_abstract.faculty_id) then
    raise exception 'abstract % has a theme that does not belong to its faculty', v_id using errcode = '23514';
  end if;
  return null;
end;
$$;

-- Checked at commit: at least one faculty and one theme, every theme belongs to one of the faculties.
create or replace function private.assert_project_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_theme uuid;
begin
  if tg_table_name = 'project_submissions' then
    v_project := new.id;
  elsif tg_op = 'DELETE' then
    v_project := old.project_id;
  else
    v_project := new.project_id;
  end if;
  select p.theme_id into v_theme from public.project_submissions p where p.id = v_project;
  if not found then return null; end if; -- the project itself was deleted

  if not exists (select 1 from public.project_faculties pf where pf.project_id = v_project) then
    raise exception 'project % must have at least one faculty', v_project using errcode = '23514';
  end if;
  if not exists (select 1 from public.project_themes x where x.project_id = v_project and x.theme_id = v_theme) then
    raise exception 'project % must have at least one theme, its main theme included', v_project using errcode = '23514';
  end if;
  if exists (select 1 from public.project_themes x join public.themes t on t.id = x.theme_id
              where x.project_id = v_project
                and not exists (select 1 from public.project_faculties pf
                                 where pf.project_id = v_project and pf.faculty_id = t.faculty_id)) then
    raise exception 'project % theme must belong to one of its faculties', v_project using errcode = '23514';
  end if;
  return null;
end;
$$;

drop trigger if exists abstracts_themes_check on public.abstract_submissions;
create constraint trigger abstracts_themes_check
  after insert or update of faculty_id, theme_id on public.abstract_submissions
  deferrable initially deferred
  for each row execute function private.assert_abstract_themes();

drop trigger if exists abstract_themes_check on public.abstract_themes;
create constraint trigger abstract_themes_check
  after insert or update or delete on public.abstract_themes
  deferrable initially deferred
  for each row execute function private.assert_abstract_themes();

drop trigger if exists project_themes_check on public.project_themes;
create constraint trigger project_themes_check
  after insert or update or delete on public.project_themes
  deferrable initially deferred
  for each row execute function private.assert_project_integrity();

-- A theme that submissions use stays with its faculty.
create or replace function private.guard_theme_faculty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.faculty_id is distinct from old.faculty_id
     and (exists (select 1 from public.abstract_themes x where x.theme_id = old.id)
          or exists (select 1 from public.project_themes x where x.theme_id = old.id)) then
    raise exception 'theme % is used by submissions and cannot move to another faculty', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists themes_faculty_guard on public.themes;
create trigger themes_faculty_guard before update of faculty_id on public.themes
  for each row execute function private.guard_theme_faculty();

-- Nobody changes their own access, not even a super admin (another one can).
-- pg_trigger_depth() > 1: a faculty was deleted, which clears assigned_faculty_id.
create or replace function private.guard_own_admin_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.user_id = auth.uid() and pg_trigger_depth() = 1
     and (tg_op = 'DELETE'
          or new.user_id is distinct from old.user_id
          or new.role is distinct from old.role
          or new.is_active is distinct from old.is_active
          or new.assigned_faculty_id is distinct from old.assigned_faculty_id) then
    raise exception 'admins cannot change their own access' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists admin_users_guard_own on public.admin_users;
create trigger admin_users_guard_own before update or delete on public.admin_users
  for each row execute function private.guard_own_admin_record();

create or replace function private.audit_admin_users()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role and new.is_active is not distinct from old.is_active
     and new.full_name is not distinct from old.full_name
     and new.assigned_faculty_id is not distinct from old.assigned_faculty_id then
    return new; -- sign-in time / password flags only: not audited here
  end if;
  perform private.audit('admin_user_' || lower(tg_op), coalesce(new.email, old.email),
    jsonb_strip_nulls(jsonb_build_object(
      'role', coalesce(new.role, old.role),
      'previous_role', case when tg_op = 'UPDATE' and new.role <> old.role then old.role end,
      'active', coalesce(new.is_active, old.is_active),
      'assigned_faculty', case when tg_op <> 'DELETE'
                               then (select f.slug from public.faculties f where f.id = new.assigned_faculty_id) end)));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Helpers: whose submissions an admin may see
-- ---------------------------------------------------------------------
-- All faculties for a super admin, the allowed ones for other active admins,
-- none for everybody else.
create or replace function private.allowed_faculties(p_user uuid default auth.uid())
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when a.role = 'super_admin'
                then array(select f.id from public.faculties f)
                else array(select x.faculty_id from public.admin_user_faculties x where x.user_id = a.user_id) end
      from public.admin_users a
     where a.user_id = p_user and a.is_active), '{}'::uuid[])
$$;

create or replace function private.submission_faculties(p_type text, p_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'abstract' then (select array[a.faculty_id] from public.abstract_submissions a where a.id = p_id)
    when 'project' then (select array_agg(pf.faculty_id) from public.project_faculties pf where pf.project_id = p_id)
  end
$$;

-- A joint project is in scope when at least one of its faculties is allowed.
create or replace function private.submission_in_scope(p_type text, p_id uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.submission_faculties(p_type, p_id) && private.allowed_faculties(p_user), false)
$$;

create or replace function private.can_view_submission(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.submission_in_scope(p_type, p_id)
     and (private.has_permission('submissions.view_all')
          or (private.has_permission('submissions.review') and private.is_assigned(p_type, p_id)))
$$;

-- Stops a change when one of the submissions belongs to faculties the admin may not see.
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
                and not private.submission_in_scope(p_type, x.id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.submission_themes(p_type text, p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'title_en', t.title_en, 'title_ar', t.title_ar, 'is_conference', t.faculty_id is null,
           'faculty_id', t.faculty_id, 'faculty_en', f.name_en, 'faculty_ar', f.name_ar)
           order by f.sort_order nulls first, t.sort_order, t.id), '[]'::jsonb)
    from (select x.theme_id from public.abstract_themes x where p_type = 'abstract' and x.abstract_id = p_id
          union all
          select x.theme_id from public.project_themes x where p_type = 'project' and x.project_id = p_id) c
    join public.themes t on t.id = c.theme_id
    left join public.faculties f on f.id = t.faculty_id
$$;

-- The themes chosen in a form: payload.theme_ids, or payload.theme_id from an
-- older page. There must be at least one, none twice, and every one must be a
-- published theme of p_faculties. p_themes comes back in display order.
create or replace function private.chosen_themes(payload jsonb, p_faculties uuid[], out p_themes uuid[], out p_error jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_field text := case when payload ? 'theme_ids' then 'theme_ids' else 'theme_id' end;
  v_raw jsonb := case when payload ? 'theme_ids' then payload -> 'theme_ids'
                      when coalesce(payload ->> 'theme_id', '') = '' then '[]'::jsonb
                      else jsonb_build_array(payload -> 'theme_id') end;
begin
  if jsonb_typeof(v_raw) <> 'array' or jsonb_array_length(v_raw) = 0 then
    p_error := private.fail(v_field, 'required');
    return;
  end if;
  select array_agg(t.id order by f.sort_order, t.sort_order, t.id) into p_themes
    from public.themes t join public.faculties f on f.id = t.faculty_id
   where t.is_published and t.faculty_id = any (p_faculties)
     and t.id in (select private.try_uuid(value) from jsonb_array_elements_text(v_raw));
  if coalesce(cardinality(p_themes), 0) <> jsonb_array_length(v_raw) then
    p_themes := null;
    p_error := private.fail(v_field, 'invalid_theme');
  end if;
end;
$$;

-- "View all submissions" now means: all of the allowed faculties.
update public.admin_permissions
   set label_en = 'View submissions of the allowed faculties', label_ar = 'عرض مشاركات الكليات المسموح بها'
 where key = 'submissions.view_all';
update public.admin_roles
   set description_en = 'Manages conference content, and the submissions, reviewer assignments and decisions of the allowed faculties.',
       description_ar = 'يدير محتوى المؤتمر، ومشاركات الكليات المسموح له بها وتوزيعها على المراجعين والقرارات الخاصة بها.'
 where key = 'conference_admin'
   and description_en = 'Manages submissions, reviewer assignments, decisions and conference content.';
update public.admin_roles
   set description_en = 'Views the submissions and reports of the allowed faculties without changing data.',
       description_ar = 'يطّلع على مشاركات الكليات المسموح له بها وتقاريرها دون تعديل البيانات.'
 where key = 'read_only'
   and description_en = 'Views authorised records and reports without changing data.';

-- ---------------------------------------------------------------------
-- 6. Submitting and tracking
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
  v_themes uuid[];
  v_user uuid := private.try_uuid(payload ->> 'submitted_by');
  v_text text := btrim(coalesce(payload ->> 'abstract', ''));
  v_locale text := coalesce(nullif(payload ->> 'locale', ''), 'en');
  v_words integer;
  v_err jsonb;
  v_hash text;
  v_existing record;
  v_team uuid;
  v_ref text;
  v_id uuid;
  v_tracking text;
  v_constraint text;
  attempt integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' or v_key is null then
    return private.fail('form', 'invalid_payload');
  end if;

  -- Idempotent replay from the same form session: same reference, fresh tracking key.
  select a.id, a.reference_code into v_existing from public.abstract_submissions a where a.idempotency_key = v_key;
  if found then
    v_tracking := private.new_tracking_key();
    update public.abstract_submissions set tracking_key_hash = private.tracking_hash(v_tracking, v_existing.id) where id = v_existing.id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing.reference_code, 'tracking_key', v_tracking);
  end if;

  select * into s from public.site_settings where id = 1;
  if not found or not s.submissions_open then return private.fail('form', 'submissions_closed'); end if;
  if s.abstract_deadline is not null and now() > s.abstract_deadline then return private.fail('form', 'deadline_passed'); end if;
  if s.require_student_accounts and v_user is null then return private.fail('form', 'account_required'); end if;
  if v_locale not in ('en', 'ar') then v_locale := 'en'; end if;

  v_err := private.validate_team_fields(payload);
  if v_err is not null then return v_err; end if;

  if v_faculty is null then return private.fail('faculty_id', 'required'); end if;
  if not exists (select 1 from public.faculties f where f.id = v_faculty and f.is_published) then
    return private.fail('faculty_id', 'invalid_faculty');
  end if;
  select c.p_themes, c.p_error into v_themes, v_err from private.chosen_themes(payload, array[v_faculty]) c;
  if v_err is not null then return v_err; end if;

  v_words := private.word_count(v_text);
  if v_words = 0 then return private.fail('abstract', 'required'); end if;
  if v_words < 10 then return private.fail('abstract', 'too_short'); end if;
  if v_words > s.abstract_word_limit then return private.fail('abstract', 'word_limit'); end if;

  v_err := private.validate_members(payload -> 'members', s.min_team_members, s.max_team_members);
  if v_err is not null then return v_err; end if;

  v_hash := encode(sha256(convert_to(
              lower(private.normalize_space(payload ->> 'group_name')) || '|' || v_faculty::text || '|' ||
              private.members_fingerprint(payload -> 'members') || '|' || lower(private.normalize_space(v_text)), 'UTF8')), 'hex');
  select a.reference_code into v_ref from public.abstract_submissions a where a.content_hash = v_hash;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_ref, 'tracking_key', null);
  end if;

  for attempt in 1 .. 6 loop
    begin
      v_id := gen_random_uuid();
      v_ref := 'IUSF27-A-' || private.random_code(6);
      v_tracking := private.new_tracking_key();
      v_team := private.insert_team(payload);
      insert into public.abstract_submissions
        (id, reference_code, team_id, faculty_id, theme_id, abstract_text, word_count, locale,
         idempotency_key, content_hash, tracking_key_hash, submitted_by)
      values
        (v_id, v_ref, v_team, v_faculty, v_themes[1], v_text, v_words, v_locale,
         v_key, v_hash, private.tracking_hash(v_tracking, v_id), v_user);
      insert into public.abstract_themes (abstract_id, theme_id) select v_id, x from unnest(v_themes) as x;
      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status)
      values ('abstract', v_id, null, 'submitted');
      return jsonb_build_object('ok', true, 'duplicate', false, 'reference_code', v_ref, 'id', v_id, 'tracking_key', v_tracking);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'abstract_submissions_reference_code_key' then
        continue;
      elsif v_constraint in ('abstract_submissions_content_hash_key', 'abstract_submissions_idempotency_key_key') then
        select a.reference_code into v_ref from public.abstract_submissions a
         where a.content_hash = v_hash or a.idempotency_key = v_key limit 1;
        return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_ref, 'tracking_key', null);
      else
        raise;
      end if;
    end;
  end loop;
  return private.fail('form', 'reference_generation_failed');
end;
$$;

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
  v_themes uuid[];
  v_user uuid := private.try_uuid(payload ->> 'submitted_by');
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
  v_existing record;
  v_team uuid;
  v_ref text;
  v_id uuid;
  v_tracking text;
  v_constraint text;
  attempt integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' or v_key is null then
    return private.fail('form', 'invalid_payload');
  end if;

  select p.id, p.reference_code into v_existing from public.project_submissions p where p.idempotency_key = v_key;
  if found then
    v_tracking := private.new_tracking_key();
    update public.project_submissions set tracking_key_hash = private.tracking_hash(v_tracking, v_existing.id) where id = v_existing.id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_existing.reference_code, 'tracking_key', v_tracking);
  end if;

  select * into s from public.site_settings where id = 1;
  if not found or not s.submissions_open then return private.fail('form', 'submissions_closed'); end if;
  if coalesce(s.project_deadline, s.abstract_deadline) is not null and now() > coalesce(s.project_deadline, s.abstract_deadline) then
    return private.fail('form', 'deadline_passed');
  end if;
  if s.require_student_accounts and v_user is null then return private.fail('form', 'account_required'); end if;
  if v_locale not in ('en', 'ar') then v_locale := 'en'; end if;

  v_err := private.validate_team_fields(payload);
  if v_err is not null then return v_err; end if;

  if jsonb_typeof(payload -> 'faculty_ids') <> 'array' or jsonb_array_length(payload -> 'faculty_ids') = 0 then
    return private.fail('faculty_ids', 'required');
  end if;
  select count(*), array_agg(distinct private.try_uuid(value)) filter (where private.try_uuid(value) is not null)
    into v_raw_count, v_faculties from jsonb_array_elements_text(payload -> 'faculty_ids');
  if v_faculties is null or cardinality(v_faculties) <> v_raw_count
     or (select count(*) from public.faculties f where f.id = any (v_faculties) and f.is_published) <> cardinality(v_faculties) then
    return private.fail('faculty_ids', 'invalid_faculty');
  end if;

  select c.p_themes, c.p_error into v_themes, v_err from private.chosen_themes(payload, v_faculties) c;
  if v_err is not null then return v_err; end if;

  if length(v_title) < 3 then return private.fail('title', 'required'); end if;
  if length(v_title) > 200 then return private.fail('title', 'too_long'); end if;
  v_words := private.word_count(v_text);
  if v_words = 0 then return private.fail('description', 'required'); end if;
  if v_words < 10 then return private.fail('description', 'too_short'); end if;
  if v_words > s.project_word_limit then return private.fail('description', 'word_limit'); end if;

  if v_video is null and s.require_video_url then return private.fail('video_url', 'required'); end if;
  if v_video is not null and (v_video !~* '^https?://[^\s/$.?#][^\s]*$' or length(v_video) > 500) then
    return private.fail('video_url', 'invalid_url');
  end if;
  if v_github is null and s.require_github_url then return private.fail('github_url', 'required'); end if;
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
              private.members_fingerprint(payload -> 'members') || '|' || lower(v_title) || '|' ||
              lower(private.normalize_space(v_text)), 'UTF8')), 'hex');
  select p.reference_code into v_ref from public.project_submissions p where p.content_hash = v_hash;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_ref, 'tracking_key', null);
  end if;

  for attempt in 1 .. 6 loop
    begin
      v_id := gen_random_uuid();
      v_ref := 'IUSF27-P-' || private.random_code(6);
      v_tracking := private.new_tracking_key();
      v_team := private.insert_team(payload);
      insert into public.project_submissions
        (id, reference_code, team_id, theme_id, title, description, word_count, video_url, github_url, locale,
         idempotency_key, content_hash, tracking_key_hash, submitted_by)
      values
        (v_id, v_ref, v_team, v_themes[1], v_title, v_text, v_words, v_video, v_github, v_locale,
         v_key, v_hash, private.tracking_hash(v_tracking, v_id), v_user);
      insert into public.project_faculties (project_id, faculty_id) select v_id, x from unnest(v_faculties) as x;
      insert into public.project_themes (project_id, theme_id) select v_id, x from unnest(v_themes) as x;
      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status)
      values ('project', v_id, null, 'submitted');
      return jsonb_build_object('ok', true, 'duplicate', false, 'reference_code', v_ref, 'id', v_id, 'tracking_key', v_tracking);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'project_submissions_reference_code_key' then
        continue;
      elsif v_constraint in ('project_submissions_content_hash_key', 'project_submissions_idempotency_key_key') then
        select p.reference_code into v_ref from public.project_submissions p
         where p.content_hash = v_hash or p.idempotency_key = v_key limit 1;
        return jsonb_build_object('ok', true, 'duplicate', true, 'reference_code', v_ref, 'tracking_key', null);
      else
        raise;
      end if;
    end;
  end loop;
  return private.fail('form', 'reference_generation_failed');
end;
$$;

create or replace function public.track_submission(p_reference text, p_key text default null,
                                                   p_student_id text default null, p_whatsapp text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ref text := upper(btrim(coalesce(p_reference, '')));
  v_type text;
  v_id uuid;
  v_team uuid;
  v_hash text;
  v_ok boolean := false;
  v_att private.tracking_attempts%rowtype;
begin
  if not coalesce((select tracking_enabled from public.site_settings where id = 1), true) then
    return private.fail('form', 'tracking_disabled');
  end if;
  if v_ref !~ '^IUSF27-[AP]-[0-9A-Z]{6}$' then
    return private.fail('reference', 'invalid_reference');
  end if;

  select * into v_att from private.tracking_attempts where reference = v_ref for update;
  if found and v_att.window_start > now() - interval '1 hour' and v_att.failures >= 8 then
    return private.fail('form', 'too_many_attempts');
  end if;

  if v_ref like 'IUSF27-A-%' then
    v_type := 'abstract';
    select a.id, a.team_id, a.tracking_key_hash into v_id, v_team, v_hash from public.abstract_submissions a where a.reference_code = v_ref;
  else
    v_type := 'project';
    select p.id, p.team_id, p.tracking_key_hash into v_id, v_team, v_hash from public.project_submissions p where p.reference_code = v_ref;
  end if;

  if v_id is not null then
    if nullif(btrim(coalesce(p_key, '')), '') is not null then
      v_ok := v_hash is not null and v_hash = private.tracking_hash(p_key, v_id);
    elsif nullif(btrim(coalesce(p_student_id, '')), '') is not null
          and length(regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g')) >= 8 then
      -- Compare the last 9 digits so "+20 100…" and "0100…" match.
      v_ok := exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id
                       where m.team_id = v_team and m.is_leader
                         and lower(m.student_id) = lower(btrim(p_student_id))
                         and right(regexp_replace(t.whatsapp, '[^0-9]', '', 'g'), 9)
                             = right(regexp_replace(p_whatsapp, '[^0-9]', '', 'g'), 9));
    end if;
  end if;

  if not v_ok then
    insert into private.tracking_attempts as t (reference, failures, window_start) values (v_ref, 1, now())
    on conflict (reference) do update
      set failures = case when t.window_start > now() - interval '1 hour' then t.failures + 1 else 1 end,
          window_start = case when t.window_start > now() - interval '1 hour' then t.window_start else now() end;
    return private.fail('form', 'not_found');
  end if;

  delete from private.tracking_attempts where reference = v_ref;

  return (
    select jsonb_build_object(
      'ok', true, 'type', v_type, 'reference_code', v_ref,
      'status', s.status, 'submitted_at', s.submitted_at, 'updated_at', coalesce(s.status_changed_at, s.submitted_at),
      'group_name', t.group_name, 'title', s.title, 'team_message', s.team_message,
      'member_count', (select count(*) from public.team_members m where m.team_id = s.team_id),
      'theme', jsonb_build_object('title_en', th.title_en, 'title_ar', th.title_ar),
      'themes', private.submission_themes(v_type, v_id),
      'faculties', (select coalesce(jsonb_agg(jsonb_build_object('name_en', f.name_en, 'name_ar', f.name_ar) order by f.sort_order), '[]'::jsonb)
                      from public.faculties f where f.id = any (s.faculty_ids)),
      'timeline', (select coalesce(jsonb_agg(jsonb_build_object('status', h.to_status, 'at', h.changed_at) order by h.changed_at, h.id), '[]'::jsonb)
                     from public.submission_status_history h where h.submission_type = v_type and h.submission_id = v_id))
    from (
      select a.status, a.submitted_at, a.status_changed_at, a.team_id, a.theme_id, a.team_message, null::text as title, array[a.faculty_id] as faculty_ids
        from public.abstract_submissions a where v_type = 'abstract' and a.id = v_id
      union all
      select p.status, p.submitted_at, p.status_changed_at, p.team_id, p.theme_id, p.team_message, p.title,
             array(select pf.faculty_id from public.project_faculties pf where pf.project_id = p.id)
        from public.project_submissions p where v_type = 'project' and p.id = v_id
    ) s
    join public.teams t on t.id = s.team_id
    join public.themes th on th.id = s.theme_id
  );
end;
$$;

create or replace function public.student_my_submissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(r order by (r ->> 'submitted_at') desc), '[]'::jsonb) from (
    select jsonb_build_object('type', 'abstract', 'reference_code', a.reference_code, 'status', a.status,
             'submitted_at', a.submitted_at, 'group_name', t.group_name, 'title', null, 'team_message', a.team_message,
             'theme', jsonb_build_object('title_en', th.title_en, 'title_ar', th.title_ar),
             'themes', private.submission_themes('abstract', a.id)) as r
      from public.abstract_submissions a join public.teams t on t.id = a.team_id join public.themes th on th.id = a.theme_id
     where a.submitted_by = auth.uid()
    union all
    select jsonb_build_object('type', 'project', 'reference_code', p.reference_code, 'status', p.status,
             'submitted_at', p.submitted_at, 'group_name', t.group_name, 'title', p.title, 'team_message', p.team_message,
             'theme', jsonb_build_object('title_en', th.title_en, 'title_ar', th.title_ar),
             'themes', private.submission_themes('project', p.id))
      from public.project_submissions p join public.teams t on t.id = p.team_id join public.themes th on th.id = p.theme_id
     where p.submitted_by = auth.uid()
  ) x
$$;

-- ---------------------------------------------------------------------
-- 7. Reading submissions: only those of the allowed faculties
-- ---------------------------------------------------------------------
create or replace function public.admin_my_permissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when a.user_id is null then null else jsonb_build_object(
    'user_id', a.user_id, 'email', a.email, 'full_name', a.full_name, 'role', a.role,
    'role_name_en', r.name_en, 'role_name_ar', r.name_ar,
    'assigned_faculty', (select jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar)
                           from public.faculties f where f.id = a.assigned_faculty_id),
    'allowed_faculties', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar)
                                                    order by f.sort_order, f.name_en), '[]'::jsonb)
                            from public.faculties f where f.id = any (private.allowed_faculties())),
    'must_change_password', a.must_change_password, 'last_sign_in_at', a.last_sign_in_at,
    'permissions', case when a.role = 'super_admin'
                        then (select jsonb_agg(p.key order by p.sort_order) from public.admin_permissions p)
                        else coalesce((select jsonb_agg(rp.permission_key) from public.role_permissions rp where rp.role_key = a.role), '[]'::jsonb) end)
  end
  from public.admin_users a join public.admin_roles r on r.key = a.role
  where a.user_id = auth.uid() and a.is_active
$$;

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
  v_faculties uuid[] := private.allowed_faculties();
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
     where s.faculty_ids && v_faculties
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

-- ---------------------------------------------------------------------
-- 8. Changing submissions: only those of the allowed faculties
-- ---------------------------------------------------------------------
create or replace function public.admin_set_status(p_type text, p_ids uuid[], p_status public.submission_status, p_note text default null)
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
  if not private.has_permission('submissions.decide') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_type not in ('abstract', 'project') then raise exception 'invalid submission type' using errcode = '22023'; end if;
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  perform private.require_scope(p_type, p_ids);
  if v_note is not null and length(v_note) > 2000 then raise exception 'note too long' using errcode = '22001'; end if;

  if p_type = 'abstract' then
    with changed as (
      select a.id, a.status as old_status from public.abstract_submissions a
       where a.id = any (p_ids) and a.status is distinct from p_status for update
    ), upd as (
      update public.abstract_submissions a set status = p_status, status_changed_at = now(), status_changed_by = auth.uid()
        from changed c where a.id = c.id returning a.id, c.old_status
    ), hist as (
      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status, note, changed_by)
      select 'abstract', u.id, u.old_status, p_status, v_note, auth.uid() from upd u returning 1
    ) select count(*) into v_count from hist;
  else
    with changed as (
      select p.id, p.status as old_status from public.project_submissions p
       where p.id = any (p_ids) and p.status is distinct from p_status for update
    ), upd as (
      update public.project_submissions p set status = p_status, status_changed_at = now(), status_changed_by = auth.uid()
        from changed c where p.id = c.id returning p.id, c.old_status
    ), hist as (
      insert into public.submission_status_history (submission_type, submission_id, from_status, to_status, note, changed_by)
      select 'project', u.id, u.old_status, p_status, v_note, auth.uid() from upd u returning 1
    ) select count(*) into v_count from hist;
  end if;
  if v_count > 0 then
    perform private.audit('status_change', p_type, jsonb_build_object('count', v_count, 'status', p_status));
  end if;
  return v_count;
end;
$$;

create or replace function public.admin_set_team_message(p_type text, p_id uuid, p_message text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_msg text := nullif(btrim(coalesce(p_message, '')), '');
begin
  if not private.has_permission('submissions.decide') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform private.require_scope(p_type, array[p_id]);
  if v_msg is not null and length(v_msg) > 2000 then raise exception 'message too long' using errcode = '22001'; end if;
  if p_type = 'abstract' then
    update public.abstract_submissions set team_message = v_msg where id = p_id;
  elsif p_type = 'project' then
    update public.project_submissions set team_message = v_msg where id = p_id;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;
  return found;
end;
$$;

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
  if not private.has_permission('submissions.notes') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform private.require_scope(p_type, array[p_id]);
  if v_notes is not null and length(v_notes) > 5000 then raise exception 'notes too long' using errcode = '22001'; end if;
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

create or replace function public.admin_delete_submission(p_type text, p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_team uuid;
  v_ref text;
begin
  if not private.has_permission('submissions.delete') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform private.require_scope(p_type, array[p_id]);
  if p_type = 'abstract' then
    delete from public.abstract_submissions where id = p_id returning team_id, reference_code into v_team, v_ref;
  elsif p_type = 'project' then
    delete from public.project_submissions where id = p_id returning team_id, reference_code into v_team, v_ref;
  else
    raise exception 'invalid submission type' using errcode = '22023';
  end if;
  if v_team is null then return false; end if;
  delete from public.teams where id = v_team;
  delete from public.submission_status_history where submission_type = p_type and submission_id = p_id;
  delete from public.submission_assignments where submission_type = p_type and submission_id = p_id;
  delete from public.submission_reviews where submission_type = p_type and submission_id = p_id;
  perform private.audit('submission_delete', v_ref, '{}'::jsonb);
  return true;
end;
$$;

-- Reviewers who can be assigned (active, role has submissions.review) and may see
-- submissions of at least one faculty of the signed-in admin.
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
             'faculty_ids', to_jsonb(private.allowed_faculties(a.user_id)),
             'open', (select count(*) from public.submission_assignments x
                       where x.reviewer_id = a.user_id
                         and not exists (select 1 from public.submission_reviews r
                                          where r.submission_type = x.submission_type and r.submission_id = x.submission_id
                                            and r.reviewer_id = a.user_id)))
           order by coalesce(a.full_name, a.email)), '[]'::jsonb)
      from public.admin_users a
     where a.is_active
       and private.allowed_faculties(a.user_id) && private.allowed_faculties()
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
    if not exists (select 1 from unnest(p_ids) as x(id) where private.submission_in_scope(p_type, x.id, p_reviewer)) then
      raise exception 'reviewer has no access to this faculty' using errcode = '22023';
    end if;
    with valid as (
      select distinct x.id from unnest(p_ids) as x(id) where private.submission_in_scope(p_type, x.id, p_reviewer)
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

create or replace function public.admin_save_review(p_type text, p_id uuid, p_recommendation text,
                                                     p_score integer default null, p_comments text default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('submissions.review') or not private.is_assigned(p_type, p_id)
     or not private.submission_in_scope(p_type, p_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.submission_reviews (submission_type, submission_id, reviewer_id, recommendation, score, comments)
  values (p_type, p_id, auth.uid(), p_recommendation, p_score, nullif(btrim(coalesce(p_comments, '')), ''))
  on conflict (submission_type, submission_id, reviewer_id) do update
    set recommendation = excluded.recommendation, score = excluded.score, comments = excluded.comments, updated_at = now();
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Statistics: only over the submissions of the allowed faculties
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
  v_faculties uuid[] := private.allowed_faculties();
  v_abstracts uuid[] := array(select a.id from public.abstract_submissions a where a.faculty_id = any (v_faculties));
  v_projects uuid[] := array(select distinct pf.project_id from public.project_faculties pf where pf.faculty_id = any (v_faculties));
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
            select faculty_id from public.abstract_submissions union select faculty_id from public.project_faculties) x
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
                      'abstracts', (select count(*) from public.abstract_submissions a where a.faculty_id = f.id),
                      'projects', (select count(*) from public.project_faculties pf where pf.faculty_id = f.id)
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
  v_faculties uuid[] := private.allowed_faculties();
  v_abstracts uuid[] := array(select a.id from public.abstract_submissions a where a.faculty_id = any (v_faculties));
  v_projects uuid[] := array(select distinct pf.project_id from public.project_faculties pf where pf.faculty_id = any (v_faculties));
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
  v_faculties uuid[] := private.allowed_faculties();
  v_abstracts uuid[] := array(select a.id from public.abstract_submissions a where a.faculty_id = any (v_faculties));
  v_projects uuid[] := array(select distinct pf.project_id from public.project_faculties pf where pf.faculty_id = any (v_faculties));
begin
  if not private.has_permission('reports.view') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'faculty_status', (select coalesce(jsonb_agg(jsonb_build_object(
        'faculty_id', f.id, 'name_en', f.name_en, 'name_ar', f.name_ar,
        'abstracts', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) from
                        (select a.status, count(*) n from public.abstract_submissions a where a.faculty_id = f.id group by a.status) s),
        'projects', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) from
                        (select p.status, count(*) n from public.project_submissions p join public.project_faculties pf on pf.project_id = p.id
                          where pf.faculty_id = f.id group by p.status) s)) order by f.sort_order), '[]'::jsonb)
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
-- 10. Managing admins
-- ---------------------------------------------------------------------
-- Saves one admin with role, status and faculties: all of it or nothing. Returns
-- true when the admin is new. Without p_must_change_password that flag stays.
create or replace function public.admin_save_user(
  p_user                 uuid,
  p_email                text,
  p_full_name            text,
  p_role                 text,
  p_is_active            boolean,
  p_assigned_faculty     uuid,
  p_allowed_faculties    uuid[],
  p_must_change_password boolean default null
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_allowed uuid[] := array(select distinct x from unnest(p_allowed_faculties) as x order by x);
  v_before uuid[];
  v_new boolean;
begin
  if not private.has_permission('users.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.admin_roles r where r.key = p_role) then
    raise exception 'unknown role' using errcode = '22023';
  end if;
  if (select count(*) from public.faculties f where f.id = any (v_allowed)) <> cardinality(v_allowed)
     or (p_assigned_faculty is not null and not exists (select 1 from public.faculties f where f.id = p_assigned_faculty)) then
    raise exception 'unknown faculty' using errcode = '22023';
  end if;

  v_new := not exists (select 1 from public.admin_users a where a.user_id = p_user);
  v_before := array(select x.faculty_id from public.admin_user_faculties x where x.user_id = p_user order by 1);
  if p_user = auth.uid() and v_allowed <> v_before then
    raise exception 'admins cannot change their own access' using errcode = '42501';
  end if;

  if v_new then
    insert into public.admin_users (user_id, email, full_name, role, is_active, assigned_faculty_id, must_change_password, created_by)
    values (p_user, p_email, nullif(btrim(p_full_name), ''), p_role, p_is_active, p_assigned_faculty,
            coalesce(p_must_change_password, false), auth.uid());
  else
    update public.admin_users
       set email = p_email, full_name = nullif(btrim(p_full_name), ''), role = p_role, is_active = p_is_active,
           assigned_faculty_id = p_assigned_faculty,
           must_change_password = coalesce(p_must_change_password, must_change_password)
     where user_id = p_user;
  end if;

  if v_allowed <> v_before then
    delete from public.admin_user_faculties where user_id = p_user and faculty_id <> all (v_allowed);
    insert into public.admin_user_faculties (user_id, faculty_id, granted_by)
    select p_user, x, auth.uid() from unnest(v_allowed) as x
    on conflict do nothing;
    perform private.audit('admin_user_faculties', p_email, jsonb_build_object(
      'allowed', (select coalesce(jsonb_agg(f.slug order by f.sort_order), '[]'::jsonb) from public.faculties f where f.id = any (v_allowed)),
      'previous', (select coalesce(jsonb_agg(f.slug order by f.sort_order), '[]'::jsonb) from public.faculties f where f.id = any (v_before))));
  end if;
  return v_new;
end;
$$;

-- ---------------------------------------------------------------------
-- 11. Function privileges (existing functions keep theirs)
-- ---------------------------------------------------------------------
revoke execute on function public.admin_save_user(uuid, text, text, text, boolean, uuid, uuid[], boolean) from public, anon;
grant execute on function public.admin_save_user(uuid, text, text, text, boolean, uuid, uuid[], boolean) to authenticated, service_role;

revoke execute on function
  private.assert_abstract_themes(),
  private.guard_theme_faculty(),
  private.guard_own_admin_record(),
  private.allowed_faculties(uuid),
  private.submission_faculties(text, uuid),
  private.submission_in_scope(text, uuid, uuid),
  private.require_scope(text, uuid[]),
  private.submission_themes(text, uuid),
  private.chosen_themes(jsonb, uuid[])
from public;
