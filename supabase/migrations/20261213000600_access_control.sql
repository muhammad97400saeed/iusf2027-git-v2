-- =====================================================================
-- IUSF 2027 — Access control v2
--   • Configurable roles + permission matrix (super_admin, conference_admin,
--     reviewer, read_only, and custom roles)
--   • Reviewer assignments and evaluations
--   • Protection of student contact data (masking without permission)
--   • Secure submission tracking (reference + tracking key, or reference +
--     leader student ID + WhatsApp) with lock-out
--   • Audit log, forced password change, optional student accounts
-- Works on a fresh install (after 100–500) and upgrades an existing one.
-- Idempotent: safe to run more than once.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Roles and permissions catalogue
-- ---------------------------------------------------------------------
create table if not exists public.admin_roles (
  key            text primary key check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name_en        text not null check (length(btrim(name_en)) between 2 and 80),
  name_ar        text not null check (length(btrim(name_ar)) between 2 and 80),
  description_en text not null default '',
  description_ar text not null default '',
  is_system      boolean not null default false,
  sort_order     integer not null default 100,
  created_at     timestamptz not null default now()
);

create table if not exists public.admin_permissions (
  key        text primary key,
  group_key  text not null,
  label_en   text not null,
  label_ar   text not null,
  grantable  boolean not null default true, -- false: reserved for super_admin
  sort_order integer not null default 0
);

create table if not exists public.role_permissions (
  role_key       text not null references public.admin_roles (key) on update cascade on delete cascade,
  permission_key text not null references public.admin_permissions (key) on delete cascade,
  primary key (role_key, permission_key)
);

insert into public.admin_roles (key, name_en, name_ar, description_en, description_ar, is_system, sort_order) values
  ('super_admin', 'Super Admin', 'مشرف عام',
   'Full system access, including users, roles and the audit log.',
   'صلاحيات كاملة على النظام، بما في ذلك المستخدمون والأدوار وسجل التدقيق.', true, 1),
  ('conference_admin', 'Conference Admin', 'مسؤول المؤتمر',
   'Manages submissions, reviewer assignments, decisions and conference content.',
   'يدير المشاركات وتوزيعها على المراجعين والقرارات ومحتوى المؤتمر.', true, 2),
  ('reviewer', 'Reviewer', 'مراجع',
   'Views and evaluates the submissions assigned to them.',
   'يطّلع على المشاركات المسندة إليه ويقيّمها.', true, 3),
  ('read_only', 'Read-Only Admin', 'مشرف للاطلاع فقط',
   'Views authorised records and reports without changing data.',
   'يطّلع على السجلات والتقارير المصرّح بها دون تعديل البيانات.', true, 4)
on conflict (key) do nothing;

insert into public.admin_permissions (key, group_key, label_en, label_ar, grantable, sort_order) values
  ('submissions.view_all',     'submissions', 'View all submissions',                         'عرض جميع المشاركات', true, 10),
  ('submissions.view_contact', 'submissions', 'See student IDs and WhatsApp numbers',         'عرض الأرقام الجامعية وأرقام الواتساب', true, 20),
  ('submissions.review',       'submissions', 'Evaluate assigned submissions',                'تقييم المشاركات المسندة', true, 30),
  ('submissions.assign',       'submissions', 'Assign submissions to reviewers',              'إسناد المشاركات إلى المراجعين', true, 40),
  ('submissions.decide',       'submissions', 'Change status and message the team',           'تغيير الحالة ومراسلة الفريق', true, 50),
  ('submissions.notes',        'submissions', 'Write internal notes',                         'كتابة الملاحظات الداخلية', true, 60),
  ('submissions.export',       'submissions', 'Download exports (CSV / Excel)',               'تنزيل الملفات (CSV / Excel)', true, 70),
  ('submissions.delete',       'submissions', 'Delete submissions',                           'حذف المشاركات', true, 80),
  ('faculties.manage',         'content',     'Manage faculties and research themes',         'إدارة الكليات والمحاور البحثية', true, 110),
  ('content.manage',           'content',     'Manage website text and committee',            'إدارة نصوص الموقع واللجنة', true, 120),
  ('settings.manage',          'content',     'Manage conference settings and deadlines',     'إدارة إعدادات المؤتمر والمواعيد', true, 130),
  ('reports.view',             'reports',     'View reports and analytics',                   'عرض التقارير والتحليلات', true, 210),
  ('users.manage',             'system',      'Manage admin users and roles',                 'إدارة المشرفين والأدوار', false, 310),
  ('audit.view',               'system',      'View the audit log',                           'عرض سجل التدقيق', false, 320)
on conflict (key) do update
  set group_key = excluded.group_key, label_en = excluded.label_en, label_ar = excluded.label_ar,
      grantable = excluded.grantable, sort_order = excluded.sort_order;

-- Default matrix, seeded only once per role so later edits are never overwritten.
do $$
begin
  if not exists (select 1 from public.role_permissions where role_key = 'conference_admin') then
    insert into public.role_permissions (role_key, permission_key)
    select 'conference_admin', k from unnest(array[
      'submissions.view_all','submissions.view_contact','submissions.review','submissions.assign',
      'submissions.decide','submissions.notes','submissions.export',
      'faculties.manage','content.manage','settings.manage','reports.view']) k;
  end if;
  if not exists (select 1 from public.role_permissions where role_key = 'reviewer') then
    insert into public.role_permissions (role_key, permission_key) values ('reviewer', 'submissions.review');
  end if;
  if not exists (select 1 from public.role_permissions where role_key = 'read_only') then
    insert into public.role_permissions (role_key, permission_key)
    select 'read_only', k from unnest(array['submissions.view_all','reports.view']) k;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Drop policies that use the old enum-based checks (recreated below)
-- ---------------------------------------------------------------------
drop policy if exists "faculties: editors insert" on public.faculties;
drop policy if exists "faculties: editors update" on public.faculties;
drop policy if exists "faculties: super admins delete" on public.faculties;
drop policy if exists "themes: editors insert" on public.themes;
drop policy if exists "themes: editors update" on public.themes;
drop policy if exists "themes: editors delete" on public.themes;
drop policy if exists "settings: editors update" on public.site_settings;
drop policy if exists "content: editors update" on public.content_blocks;
drop policy if exists "content: super admins insert" on public.content_blocks;
drop policy if exists "content: super admins delete" on public.content_blocks;
drop policy if exists "committee: editors insert" on public.committee_members;
drop policy if exists "committee: editors update" on public.committee_members;
drop policy if exists "committee: editors delete" on public.committee_members;
drop policy if exists "admin users: read self or super admin" on public.admin_users;
drop policy if exists "admin users: super admins insert" on public.admin_users;
drop policy if exists "admin users: super admins update" on public.admin_users;
drop policy if exists "admin users: super admins delete" on public.admin_users;
drop policy if exists "teams: admins read" on public.teams;
drop policy if exists "team members: admins read" on public.team_members;
drop policy if exists "abstracts: admins read" on public.abstract_submissions;
drop policy if exists "projects: admins read" on public.project_submissions;
drop policy if exists "project faculties: admins read" on public.project_faculties;
drop policy if exists "status history: admins read" on public.submission_status_history;
drop policy if exists "public-media: editors upload" on storage.objects;
drop policy if exists "public-media: editors update" on storage.objects;
drop policy if exists "public-media: editors delete" on storage.objects;

-- ---------------------------------------------------------------------
-- 3. admin_users.role: enum -> text referencing admin_roles
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'admin_users'
                and column_name = 'role' and data_type = 'USER-DEFINED') then
    alter table public.admin_users alter column role drop default;
    alter table public.admin_users alter column role type text
      using (case role::text when 'editor' then 'conference_admin' else role::text end);
  end if;
  alter table public.admin_users alter column role set default 'reviewer';
  if not exists (select 1 from pg_constraint where conname = 'admin_users_role_fkey') then
    alter table public.admin_users add constraint admin_users_role_fkey
      foreign key (role) references public.admin_roles (key) on update cascade on delete restrict;
  end if;
end $$;

alter table public.admin_users add column if not exists must_change_password boolean not null default false;
alter table public.admin_users add column if not exists last_sign_in_at timestamptz;

-- ---------------------------------------------------------------------
-- 4. New submission columns and settings
-- ---------------------------------------------------------------------
alter table public.abstract_submissions add column if not exists team_message text check (team_message is null or length(team_message) <= 2000);
alter table public.abstract_submissions add column if not exists tracking_key_hash text;
alter table public.abstract_submissions add column if not exists submitted_by uuid references auth.users (id) on delete set null;
alter table public.project_submissions add column if not exists team_message text check (team_message is null or length(team_message) <= 2000);
alter table public.project_submissions add column if not exists tracking_key_hash text;
alter table public.project_submissions add column if not exists submitted_by uuid references auth.users (id) on delete set null;
create index if not exists abstracts_submitted_by_idx on public.abstract_submissions (submitted_by) where submitted_by is not null;
create index if not exists projects_submitted_by_idx on public.project_submissions (submitted_by) where submitted_by is not null;

alter table public.site_settings add column if not exists require_student_accounts boolean not null default false;
alter table public.site_settings add column if not exists tracking_enabled boolean not null default true;
alter table public.site_settings add column if not exists student_email_domain text
  check (student_email_domain is null or student_email_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$');


-- Official logos from iu.edu.eg as defaults (admins can upload their own copies).
update public.site_settings
   set logo_url = coalesce(logo_url, 'https://iu.edu.eg/wp-content/uploads/2024/06/innovation-university-Logo-330x104.png'),
       logo_light_url = coalesce(logo_light_url, 'https://iu.edu.eg/wp-content/uploads/2024/06/LogoWhite-448x142.png')
 where id = 1;

-- ---------------------------------------------------------------------
-- 5. Reviewer assignments, evaluations, audit log, tracking lock-out
-- ---------------------------------------------------------------------
create table if not exists public.submission_assignments (
  submission_type text not null check (submission_type in ('abstract', 'project')),
  submission_id   uuid not null,
  reviewer_id     uuid not null references public.admin_users (user_id) on delete cascade,
  assigned_by     uuid,
  assigned_at     timestamptz not null default now(),
  primary key (submission_type, submission_id, reviewer_id)
);
create index if not exists assignments_reviewer_idx on public.submission_assignments (reviewer_id);

create table if not exists public.submission_reviews (
  submission_type text not null check (submission_type in ('abstract', 'project')),
  submission_id   uuid not null,
  reviewer_id     uuid not null references public.admin_users (user_id) on delete cascade,
  recommendation  text not null check (recommendation in ('accept', 'minor_revision', 'major_revision', 'reject')),
  score           smallint check (score between 1 and 10),
  comments        text check (comments is null or length(comments) <= 5000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (submission_type, submission_id, reviewer_id)
);

create table if not exists public.admin_audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  actor_email text,
  action      text not null,
  target      text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_created_idx on public.admin_audit_log (created_at desc);

create table if not exists private.tracking_attempts (
  reference    text primary key,
  failures     integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.admin_roles            enable row level security;
alter table public.admin_permissions      enable row level security;
alter table public.role_permissions       enable row level security;
alter table public.submission_assignments enable row level security;
alter table public.submission_reviews     enable row level security;
alter table public.admin_audit_log        enable row level security;
alter table private.tracking_attempts     enable row level security;

-- ---------------------------------------------------------------------
-- 6. Permission helpers
-- ---------------------------------------------------------------------
create or replace function private.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
     where a.user_id = auth.uid()
       and a.is_active
       and not a.must_change_password   -- temporary password: no rights until changed
       and (a.role = 'super_admin'
            or exists (select 1 from public.role_permissions rp
                        where rp.role_key = a.role and rp.permission_key = p_permission))
  )
$$;

create or replace function private.has_any_permission(variadic p_permissions text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
     where a.user_id = auth.uid()
       and a.is_active
       and not a.must_change_password
       and (a.role = 'super_admin'
            or exists (select 1 from public.role_permissions rp
                        where rp.role_key = a.role and rp.permission_key = any (p_permissions)))
  )
$$;

create or replace function private.is_assigned(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.submission_assignments x
                  where x.submission_type = p_type and x.submission_id = p_id and x.reviewer_id = auth.uid())
$$;

create or replace function private.can_view_submission(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission('submissions.view_all')
      or (private.has_permission('submissions.review') and private.is_assigned(p_type, p_id))
$$;

create or replace function private.mask_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p is null then null
              when length(p) <= 5 then repeat('•', length(p))
              else left(p, case when p like '+%' then 3 else 2 end)
                   || repeat('•', length(p) - (case when p like '+%' then 3 else 2 end) - 3)
                   || right(p, 3) end
$$;

create or replace function private.mask_id(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p is null then null when length(p) <= 2 then '••' else left(p, 2) || repeat('•', least(length(p) - 2, 6)) end
$$;

create or replace function private.audit(p_action text, p_target text default null, p_details jsonb default '{}'::jsonb)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.admin_audit_log (actor_id, actor_email, action, target, details)
  values (auth.uid(),
          (select a.email from public.admin_users a where a.user_id = auth.uid()),
          p_action, p_target, coalesce(p_details, '{}'::jsonb))
$$;

create or replace function private.tracking_hash(p_key text, p_id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_key, ''), '[^A-Za-z0-9]', '', 'g')) || ':' || p_id::text, 'UTF8')), 'hex')
$$;

create or replace function private.new_tracking_key()
returns text
language sql
volatile
set search_path = ''
as $$
  select private.random_code(4) || '-' || private.random_code(4) || '-' || private.random_code(4)
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.current_admin_role() to anon, authenticated, service_role;
grant execute on function private.is_admin() to anon, authenticated, service_role;
grant execute on function private.has_admin_role(public.admin_role[]) to anon, authenticated, service_role;
grant execute on function private.has_permission(text) to anon, authenticated, service_role;
grant execute on function private.has_any_permission(text[]) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 7. Integrity triggers for roles, permissions and auditing
-- ---------------------------------------------------------------------
create or replace function private.guard_role_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    if new.role_key <> 'super_admin'
       and exists (select 1 from public.admin_permissions p where p.key = new.permission_key and not p.grantable) then
      raise exception 'permission % is reserved for super admins', new.permission_key using errcode = '42501';
    end if;
  end if;
  perform private.audit('role_permission_' || lower(tg_op), coalesce(new.role_key, old.role_key),
                        jsonb_build_object('permission', coalesce(new.permission_key, old.permission_key)));
  return coalesce(new, old);
end;
$$;
drop trigger if exists role_permissions_guard on public.role_permissions;
create trigger role_permissions_guard before insert or update or delete on public.role_permissions
  for each row execute function private.guard_role_permissions();

create or replace function private.guard_admin_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and old.is_system then
    raise exception 'system roles cannot be deleted' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.is_system and new.key <> old.key then
    raise exception 'system role keys cannot change' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.is_system := false;
  elsif tg_op = 'UPDATE' then
    new.is_system := old.is_system;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists admin_roles_guard on public.admin_roles;
create trigger admin_roles_guard before insert or update or delete on public.admin_roles
  for each row execute function private.guard_admin_roles();

create or replace function private.audit_admin_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.audit('role_' || lower(tg_op), coalesce(new.key, old.key), '{}'::jsonb);
  return null;
end;
$$;
drop trigger if exists admin_roles_audit on public.admin_roles;
create trigger admin_roles_audit after insert or update or delete on public.admin_roles
  for each row execute function private.audit_admin_roles();

create or replace function private.audit_admin_users()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role and new.is_active is not distinct from old.is_active
     and new.full_name is not distinct from old.full_name then
    return new; -- sign-in time / password flags only: not audited here
  end if;
  perform private.audit('admin_user_' || lower(tg_op), coalesce(new.email, old.email),
    jsonb_strip_nulls(jsonb_build_object(
      'role', coalesce(new.role, old.role),
      'previous_role', case when tg_op = 'UPDATE' and new.role <> old.role then old.role end,
      'active', coalesce(new.is_active, old.is_active))));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists admin_users_audit on public.admin_users;
create trigger admin_users_audit after insert or update or delete on public.admin_users
  for each row execute function private.audit_admin_users();

create or replace function private.audit_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_changed text[];
begin
  select array_agg(n.key order by n.key) into v_changed
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o on o.key = n.key
   where n.value is distinct from o.value and n.key not in ('updated_at', 'updated_by');
  if v_changed is not null then
    perform private.audit('settings_update', 'site_settings', jsonb_build_object('fields', v_changed));
  end if;
  return new;
end;
$$;
drop trigger if exists site_settings_audit on public.site_settings;
create trigger site_settings_audit after update on public.site_settings
  for each row execute function private.audit_settings();

-- Student accounts can only be switched on or off by a super admin
-- (people with users.manage), even though other admins may edit settings.
create or replace function private.guard_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and (new.require_student_accounts is distinct from old.require_student_accounts
          or new.student_email_domain is distinct from old.student_email_domain)
     and not private.has_permission('users.manage') then
    raise exception 'only a super admin can change student account settings' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists site_settings_guard on public.site_settings;
create trigger site_settings_guard before update on public.site_settings
  for each row execute function private.guard_settings();

-- Trigger functions run with the owner's rights: submission tables are no
-- longer readable by signed-in users directly, and deferred integrity checks
-- fire at commit time in the caller's role. They only read/check, so this is
-- safe; none of them can be called directly (not exposed, execute revoked).
alter function private.assert_team_has_one_leader() security definer;
alter function private.assert_abstract_theme() security definer;
alter function private.assert_project_integrity() security definer;
alter function private.protect_last_super_admin() security definer;
alter function private.stamp_updated_by() security definer;
alter function private.guard_role_permissions() security definer;
alter function private.guard_admin_roles() security definer;
alter function private.audit_admin_roles() security definer;
alter function private.audit_admin_users() security definer;
alter function private.audit_settings() security definer;

-- ---------------------------------------------------------------------
-- 8. Grants and Row Level Security policies (permission based)
-- ---------------------------------------------------------------------
-- Submission data is never read directly: only through the admin_* functions
-- below, which check permissions and mask contact details.
revoke all on public.teams, public.team_members, public.abstract_submissions, public.project_submissions,
              public.project_faculties, public.submission_status_history,
              public.submission_assignments, public.submission_reviews, public.admin_audit_log
  from anon, authenticated;
revoke all on public.admin_roles, public.admin_permissions, public.role_permissions from anon;
grant select on public.admin_roles, public.admin_permissions, public.role_permissions to authenticated;
grant insert, update, delete on public.admin_roles, public.role_permissions to authenticated;
grant all on public.admin_roles, public.admin_permissions, public.role_permissions,
             public.submission_assignments, public.submission_reviews, public.admin_audit_log to service_role;
grant all on private.tracking_attempts to service_role;

create policy "faculties: editors insert" on public.faculties for insert to authenticated
  with check ((select private.has_permission('faculties.manage')));
create policy "faculties: editors update" on public.faculties for update to authenticated
  using ((select private.has_permission('faculties.manage'))) with check ((select private.has_permission('faculties.manage')));
create policy "faculties: super admins delete" on public.faculties for delete to authenticated
  using ((select private.has_permission('faculties.manage')));

create policy "themes: editors insert" on public.themes for insert to authenticated
  with check ((select private.has_permission('faculties.manage')));
create policy "themes: editors update" on public.themes for update to authenticated
  using ((select private.has_permission('faculties.manage'))) with check ((select private.has_permission('faculties.manage')));
create policy "themes: editors delete" on public.themes for delete to authenticated
  using ((select private.has_permission('faculties.manage')));

create policy "settings: editors update" on public.site_settings for update to authenticated
  using ((select private.has_permission('settings.manage'))) with check ((select private.has_permission('settings.manage')));

create policy "content: editors update" on public.content_blocks for update to authenticated
  using ((select private.has_permission('content.manage'))) with check ((select private.has_permission('content.manage')));
create policy "content: super admins insert" on public.content_blocks for insert to authenticated
  with check ((select private.has_permission('users.manage')));
create policy "content: super admins delete" on public.content_blocks for delete to authenticated
  using ((select private.has_permission('users.manage')));

create policy "committee: editors insert" on public.committee_members for insert to authenticated
  with check ((select private.has_permission('content.manage')));
create policy "committee: editors update" on public.committee_members for update to authenticated
  using ((select private.has_permission('content.manage'))) with check ((select private.has_permission('content.manage')));
create policy "committee: editors delete" on public.committee_members for delete to authenticated
  using ((select private.has_permission('content.manage')));

create policy "admin users: read self or super admin" on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.manage')));
create policy "admin users: super admins insert" on public.admin_users for insert to authenticated
  with check ((select private.has_permission('users.manage')));
create policy "admin users: super admins update" on public.admin_users for update to authenticated
  using ((select private.has_permission('users.manage'))) with check ((select private.has_permission('users.manage')));
create policy "admin users: super admins delete" on public.admin_users for delete to authenticated
  using ((select private.has_permission('users.manage')));

drop policy if exists "roles: admins read" on public.admin_roles;
create policy "roles: admins read" on public.admin_roles for select to authenticated using ((select private.is_admin()));
drop policy if exists "roles: managers write" on public.admin_roles;
create policy "roles: managers write" on public.admin_roles for all to authenticated
  using ((select private.has_permission('users.manage'))) with check ((select private.has_permission('users.manage')));
drop policy if exists "permissions: admins read" on public.admin_permissions;
create policy "permissions: admins read" on public.admin_permissions for select to authenticated using ((select private.is_admin()));
drop policy if exists "role permissions: admins read" on public.role_permissions;
create policy "role permissions: admins read" on public.role_permissions for select to authenticated using ((select private.is_admin()));
drop policy if exists "role permissions: managers write" on public.role_permissions;
create policy "role permissions: managers write" on public.role_permissions for all to authenticated
  using ((select private.has_permission('users.manage'))) with check ((select private.has_permission('users.manage')));

create policy "public-media: editors upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (select private.has_any_permission('faculties.manage', 'content.manage', 'settings.manage')));
create policy "public-media: editors update" on storage.objects for update to authenticated
  using (bucket_id = 'public-media' and (select private.has_any_permission('faculties.manage', 'content.manage', 'settings.manage')))
  with check (bucket_id = 'public-media' and (select private.has_any_permission('faculties.manage', 'content.manage', 'settings.manage')));
create policy "public-media: editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and (select private.has_any_permission('faculties.manage', 'content.manage', 'settings.manage')));

-- ---------------------------------------------------------------------
-- 9. Submission functions with tracking keys and optional student accounts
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
  if v_theme is null then return private.fail('theme_id', 'required'); end if;
  if not exists (select 1 from public.themes t where t.id = v_theme and t.is_published
                   and (t.faculty_id is null or t.faculty_id = v_faculty)) then
    return private.fail('theme_id', 'invalid_theme');
  end if;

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
        (v_id, v_ref, v_team, v_faculty, v_theme, v_text, v_words, v_locale,
         v_key, v_hash, private.tracking_hash(v_tracking, v_id), v_user);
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
  v_theme uuid := private.try_uuid(payload ->> 'theme_id');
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

  if v_theme is null then return private.fail('theme_id', 'required'); end if;
  if not exists (select 1 from public.themes t where t.id = v_theme and t.is_published
                   and (t.faculty_id is null or t.faculty_id = any (v_faculties))) then
    return private.fail('theme_id', 'invalid_theme');
  end if;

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
        (v_id, v_ref, v_team, v_theme, v_title, v_text, v_words, v_video, v_github, v_locale,
         v_key, v_hash, private.tracking_hash(v_tracking, v_id), v_user);
      insert into public.project_faculties (project_id, faculty_id) select v_id, x from unnest(v_faculties) as x;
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

-- ---------------------------------------------------------------------
-- 10. Public status tracking (server only)
--   Verifies reference + tracking key, OR reference + leader student ID +
--   WhatsApp number. 8 failed attempts per reference per hour lock it.
--   Returns no student contact data and no internal notes.
-- ---------------------------------------------------------------------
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

-- Student accounts mode: a signed-in student sees only their own submissions.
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
             'theme', jsonb_build_object('title_en', th.title_en, 'title_ar', th.title_ar)) as r
      from public.abstract_submissions a join public.teams t on t.id = a.team_id join public.themes th on th.id = a.theme_id
     where a.submitted_by = auth.uid()
    union all
    select jsonb_build_object('type', 'project', 'reference_code', p.reference_code, 'status', p.status,
             'submitted_at', p.submitted_at, 'group_name', t.group_name, 'title', p.title, 'team_message', p.team_message,
             'theme', jsonb_build_object('title_en', th.title_en, 'title_ar', th.title_ar))
      from public.project_submissions p join public.teams t on t.id = p.team_id join public.themes th on th.id = p.theme_id
     where p.submitted_by = auth.uid()
  ) x
$$;

-- ---------------------------------------------------------------------
-- 11. Admin functions (permission checked, contact data masked)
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
    'must_change_password', a.must_change_password, 'last_sign_in_at', a.last_sign_in_at,
    'permissions', case when a.role = 'super_admin'
                        then (select jsonb_agg(p.key order by p.sort_order) from public.admin_permissions p)
                        else coalesce((select jsonb_agg(rp.permission_key) from public.role_permissions rp where rp.role_key = a.role), '[]'::jsonb) end)
  end
  from public.admin_users a join public.admin_roles r on r.key = a.role
  where a.user_id = auth.uid() and a.is_active
$$;

create or replace function public.admin_record_sign_in()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then return; end if;
  update public.admin_users set last_sign_in_at = now() where user_id = auth.uid();
  perform private.audit('sign_in');
end;
$$;

create or replace function public.admin_password_changed()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.admin_users set must_change_password = false where user_id = auth.uid();
  if found then perform private.audit('password_changed'); end if;
end;
$$;

create or replace function public.admin_log_event(p_action text, p_target text default null, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_action not in ('sign_out', 'sessions_revoked') then raise exception 'unsupported event' using errcode = '22023'; end if;
  perform private.audit(p_action, p_target, p_details);
end;
$$;

drop function if exists public.admin_list_submissions(text, text, uuid, uuid, public.submission_status, text, integer, integer, boolean);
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
     where (p_faculty is null or p_faculty = any (s.faculty_ids))
       and (p_theme is null or s.theme_id = p_theme)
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

create or replace function public.admin_export_submissions(
  p_type text, p_search text default null, p_faculty uuid default null, p_theme uuid default null,
  p_status public.submission_status default null, p_sort text default 'newest')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not (private.has_permission('submissions.export') and private.has_permission('submissions.view_all')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_result := public.admin_list_submissions(p_type, p_search, p_faculty, p_theme, p_status, p_sort, 5000, 0, true, 'all');
  perform private.audit('export', p_type, jsonb_build_object('rows', v_result -> 'total', 'masked', v_result -> 'masked',
    'filters', jsonb_strip_nulls(jsonb_build_object('search', p_search, 'faculty', p_faculty, 'theme', p_theme, 'status', p_status))));
  return v_result;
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

-- Reviewers who can be assigned (active, role has submissions.review).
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
             'open', (select count(*) from public.submission_assignments x
                       where x.reviewer_id = a.user_id
                         and not exists (select 1 from public.submission_reviews r
                                          where r.submission_type = x.submission_type and r.submission_id = x.submission_id
                                            and r.reviewer_id = a.user_id)))
           order by coalesce(a.full_name, a.email)), '[]'::jsonb)
      from public.admin_users a
     where a.is_active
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
  if p_assign then
    if not exists (select 1 from public.admin_users a where a.user_id = p_reviewer and a.is_active
                     and (a.role = 'super_admin' or exists (select 1 from public.role_permissions rp
                                                             where rp.role_key = a.role and rp.permission_key = 'submissions.review'))) then
      raise exception 'reviewer cannot review' using errcode = '22023';
    end if;
    with valid as (
      select id from public.abstract_submissions where p_type = 'abstract' and id = any (p_ids)
      union all
      select id from public.project_submissions where p_type = 'project' and id = any (p_ids)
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
  if not private.has_permission('submissions.review') or not private.is_assigned(p_type, p_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.submission_reviews (submission_type, submission_id, reviewer_id, recommendation, score, comments)
  values (p_type, p_id, auth.uid(), p_recommendation, p_score, nullif(btrim(coalesce(p_comments, '')), ''))
  on conflict (submission_type, submission_id, reviewer_id) do update
    set recommendation = excluded.recommendation, score = excluded.score, comments = excluded.comments, updated_at = now();
  return true;
end;
$$;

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
  if not private.has_any_permission('reports.view', 'submissions.view_all') then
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
            select faculty_id from public.abstract_submissions union select faculty_id from public.project_faculties) x),
      'faculties_total', (select count(*) from public.faculties where is_published),
      'pending_review', (select count(*) from public.abstract_submissions where status in ('submitted', 'under_review'))
                      + (select count(*) from public.project_submissions where status in ('submitted', 'under_review'))),
    'by_status', jsonb_build_object(
      'abstract', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                     from (select status, count(*) as n from public.abstract_submissions group by status) s),
      'project', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                    from (select status, count(*) as n from public.project_submissions group by status) s)),
    'by_faculty', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', f.id, 'slug', f.slug, 'name_en', f.name_en, 'name_ar', f.name_ar,
                      'short_name_en', f.short_name_en, 'short_name_ar', f.short_name_ar,
                      'abstracts', (select count(*) from public.abstract_submissions a where a.faculty_id = f.id),
                      'projects', (select count(*) from public.project_faculties pf where pf.faculty_id = f.id)
                    ) order by f.sort_order), '[]'::jsonb) from public.faculties f),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object(
                  'day', d.day,
                  'abstracts', (select count(*) from public.abstract_submissions a where (a.submitted_at at time zone 'Africa/Cairo')::date = d.day),
                  'projects', (select count(*) from public.project_submissions p where (p.submitted_at at time zone 'Africa/Cairo')::date = d.day)
                ) order by d.day), '[]'::jsonb)
                from (select generate_series(((now() at time zone 'Africa/Cairo')::date - (v_days - 1)),
                                             (now() at time zone 'Africa/Cairo')::date, interval '1 day')::date as day) d),
    'recent', (select coalesce(jsonb_agg(u.r order by u.submitted_at desc), '[]'::jsonb) from (
                 select x.r, x.submitted_at from (
                   select jsonb_build_object('type', 'abstract', 'id', a.id, 'reference_code', a.reference_code,
                            'group_name', t.group_name, 'status', a.status, 'submitted_at', a.submitted_at, 'title', null) as r, a.submitted_at
                     from public.abstract_submissions a join public.teams t on t.id = a.team_id
                   union all
                   select jsonb_build_object('type', 'project', 'id', p.id, 'reference_code', p.reference_code,
                            'group_name', t.group_name, 'status', p.status, 'submitted_at', p.submitted_at, 'title', p.title), p.submitted_at
                     from public.project_submissions p join public.teams t on t.id = p.team_id
                 ) x order by x.submitted_at desc limit 8) u),
    'reviews', jsonb_build_object(
      'assigned', (select count(distinct (submission_type, submission_id)) from public.submission_assignments),
      'reviewed', (select count(distinct (submission_type, submission_id)) from public.submission_reviews))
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
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'assigned', (select count(*) from public.submission_assignments where reviewer_id = auth.uid()),
    'reviewed', (select count(*) from public.submission_reviews r where r.reviewer_id = auth.uid()
                   and exists (select 1 from public.submission_assignments x where x.reviewer_id = r.reviewer_id
                                 and x.submission_type = r.submission_type and x.submission_id = r.submission_id)),
    'abstracts', (select count(*) from public.submission_assignments where reviewer_id = auth.uid() and submission_type = 'abstract'),
    'projects', (select count(*) from public.submission_assignments where reviewer_id = auth.uid() and submission_type = 'project'));
end;
$$;

create or replace function public.admin_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
        from public.faculties f),
    'themes', (select coalesce(jsonb_agg(jsonb_build_object(
        'theme_id', th.id, 'title_en', th.title_en, 'title_ar', th.title_ar,
        'faculty_en', f.name_en, 'faculty_ar', f.name_ar, 'is_conference', th.faculty_id is null,
        'abstracts', (select count(*) from public.abstract_submissions a where a.theme_id = th.id),
        'projects', (select count(*) from public.project_submissions p where p.theme_id = th.id))
        order by f.sort_order nulls first, th.sort_order), '[]'::jsonb)
        from public.themes th left join public.faculties f on f.id = th.faculty_id),
    'languages', jsonb_build_object(
        'abstract', (select coalesce(jsonb_object_agg(locale, n), '{}'::jsonb) from (select locale, count(*) n from public.abstract_submissions group by locale) x),
        'project', (select coalesce(jsonb_object_agg(locale, n), '{}'::jsonb) from (select locale, count(*) n from public.project_submissions group by locale) x)),
    'team_sizes', (select coalesce(jsonb_agg(jsonb_build_object('size', size, 'teams', n) order by size), '[]'::jsonb)
        from (select size, count(*) n from (select count(*) size from public.team_members group by team_id) z group by size) y),
    'reviewers', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(a.full_name, a.email),
        'assigned', (select count(*) from public.submission_assignments x where x.reviewer_id = a.user_id),
        'reviewed', (select count(*) from public.submission_reviews r where r.reviewer_id = a.user_id)) order by coalesce(a.full_name, a.email)), '[]'::jsonb)
        from public.admin_users a where exists (select 1 from public.submission_assignments x where x.reviewer_id = a.user_id)),
    'recommendations', (select coalesce(jsonb_object_agg(recommendation, n), '{}'::jsonb)
        from (select recommendation, count(*) n from public.submission_reviews group by recommendation) r)
  );
end;
$$;

create or replace function public.admin_audit_list(p_limit integer default 100, p_offset integer default 0, p_action text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('audit.view') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.admin_audit_log where p_action is null or action = p_action),
    'rows', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc, l.id desc), '[]'::jsonb) from (
               select id, actor_email, action, target, details, created_at from public.admin_audit_log
                where p_action is null or action = p_action
                order by created_at desc, id desc
                limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) l));
end;
$$;

-- ---------------------------------------------------------------------
-- 12. Function privileges
-- ---------------------------------------------------------------------
revoke execute on function public.submit_abstract(jsonb) from public, anon, authenticated;
revoke execute on function public.submit_project(jsonb) from public, anon, authenticated;
revoke execute on function public.track_submission(text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_abstract(jsonb) to service_role;
grant execute on function public.submit_project(jsonb) to service_role;
grant execute on function public.track_submission(text, text, text, text) to service_role;

revoke execute on function public.student_my_submissions() from public, anon;
grant execute on function public.student_my_submissions() to authenticated, service_role;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_my_permissions()', 'public.admin_record_sign_in()', 'public.admin_password_changed()',
    'public.admin_log_event(text, text, jsonb)',
    'public.admin_list_submissions(text, text, uuid, uuid, public.submission_status, text, integer, integer, boolean, text)',
    'public.admin_export_submissions(text, text, uuid, uuid, public.submission_status, text)',
    'public.admin_get_submission(text, uuid)', 'public.admin_set_status(text, uuid[], public.submission_status, text)',
    'public.admin_set_team_message(text, uuid, text)', 'public.admin_set_notes(text, uuid, text)',
    'public.admin_delete_submission(text, uuid)', 'public.admin_reviewer_options()',
    'public.admin_assign_reviewer(text, uuid[], uuid, boolean)', 'public.admin_save_review(text, uuid, text, integer, text)',
    'public.admin_dashboard_stats(integer)', 'public.admin_my_overview()', 'public.admin_reports()',
    'public.admin_audit_list(integer, integer, text)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
