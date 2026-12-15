-- =====================================================================
-- IUSF 2027 — Role-based access control, Row Level Security and grants
--
-- Roles (public.admin_role):
--   super_admin : everything, including managing admin users and deleting submissions
--   editor      : manage website content, faculties, themes, settings + review submissions
--   reviewer    : view submissions and change their review status / notes
--
-- Public visitors (anon) can only read published website content.
-- Submissions can only be created through the submit_* functions, which are
-- executable by the server (service_role) only — never directly from a browser.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER, private schema, fixed search_path)
-- ---------------------------------------------------------------------
-- Returns text so it keeps working after roles become a table (migration 600).
drop function if exists private.current_admin_role();
create or replace function private.current_admin_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.role::text
    from public.admin_users a
   where a.user_id = auth.uid()
     and a.is_active
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a
     where a.user_id = auth.uid() and a.is_active
  )
$$;

create or replace function private.has_admin_role(variadic p_roles public.admin_role[])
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
       and a.role::text = any (p_roles::text[])
  )
$$;

-- Functions are executable by PUBLIC by default; lock the private schema down
-- and expose only the three role helpers that RLS policies need.
revoke execute on all functions in schema private from public;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.current_admin_role() to anon, authenticated, service_role;
grant execute on function private.is_admin() to anon, authenticated, service_role;
grant execute on function private.has_admin_role(public.admin_role[]) to anon, authenticated, service_role;

-- Record who last changed settings / content.
create or replace function private.stamp_updated_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists site_settings_stamp on public.site_settings;
create trigger site_settings_stamp before update on public.site_settings
  for each row execute function private.stamp_updated_by();

drop trigger if exists content_blocks_stamp on public.content_blocks;
create trigger content_blocks_stamp before update on public.content_blocks
  for each row execute function private.stamp_updated_by();

-- Never allow the last active super_admin to be removed, demoted or deactivated.
create or replace function private.protect_last_super_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_remaining int;
begin
  if (tg_op = 'DELETE' and old.role = 'super_admin' and old.is_active)
     or (tg_op = 'UPDATE' and old.role = 'super_admin' and old.is_active
         and (new.role <> 'super_admin' or not new.is_active)) then
    select count(*) into v_remaining
      from public.admin_users a
     where a.role = 'super_admin' and a.is_active and a.user_id <> old.user_id;
    if v_remaining = 0 then
      raise exception 'cannot remove the last active super_admin' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists admin_users_protect on public.admin_users;
create trigger admin_users_protect before update or delete on public.admin_users
  for each row execute function private.protect_last_super_admin();

-- ---------------------------------------------------------------------
-- Enable RLS on every table
-- ---------------------------------------------------------------------
alter table public.faculties                 enable row level security;
alter table public.themes                    enable row level security;
alter table public.site_settings             enable row level security;
alter table public.content_blocks            enable row level security;
alter table public.committee_members         enable row level security;
alter table public.teams                     enable row level security;
alter table public.team_members              enable row level security;
alter table public.abstract_submissions      enable row level security;
alter table public.project_submissions       enable row level security;
alter table public.project_faculties         enable row level security;
alter table public.submission_status_history enable row level security;
alter table public.admin_users               enable row level security;
alter table private.rate_limit_hits          enable row level security;

-- ---------------------------------------------------------------------
-- Explicit grants (do not rely on platform default privileges)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated, public;

grant select on public.faculties, public.themes, public.site_settings,
                public.content_blocks, public.committee_members
  to anon, authenticated;

grant insert, update, delete on public.faculties, public.themes,
                                public.committee_members, public.content_blocks
  to authenticated;
grant update on public.site_settings to authenticated;

grant select on public.teams, public.team_members, public.abstract_submissions,
                public.project_submissions, public.project_faculties,
                public.submission_status_history
  to authenticated;

grant select, insert, update, delete on public.admin_users to authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on private.rate_limit_hits to service_role;

-- ---------------------------------------------------------------------
-- Policies — public website content
-- ---------------------------------------------------------------------
drop policy if exists "faculties: read published" on public.faculties;
create policy "faculties: read published" on public.faculties
  for select to anon, authenticated
  using (is_published or (select private.is_admin()));

drop policy if exists "faculties: editors insert" on public.faculties;
create policy "faculties: editors insert" on public.faculties
  for insert to authenticated
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "faculties: editors update" on public.faculties;
create policy "faculties: editors update" on public.faculties
  for update to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')))
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "faculties: super admins delete" on public.faculties;
create policy "faculties: super admins delete" on public.faculties
  for delete to authenticated
  using ((select private.has_admin_role('super_admin')));

drop policy if exists "themes: read published" on public.themes;
create policy "themes: read published" on public.themes
  for select to anon, authenticated
  using (
    (is_published and (
       faculty_id is null
       or exists (select 1 from public.faculties f where f.id = themes.faculty_id and f.is_published)))
    or (select private.is_admin())
  );

drop policy if exists "themes: editors insert" on public.themes;
create policy "themes: editors insert" on public.themes
  for insert to authenticated
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "themes: editors update" on public.themes;
create policy "themes: editors update" on public.themes
  for update to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')))
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "themes: editors delete" on public.themes;
create policy "themes: editors delete" on public.themes
  for delete to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "settings: read" on public.site_settings;
create policy "settings: read" on public.site_settings
  for select to anon, authenticated
  using (true);

drop policy if exists "settings: editors update" on public.site_settings;
create policy "settings: editors update" on public.site_settings
  for update to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')))
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "content: read" on public.content_blocks;
create policy "content: read" on public.content_blocks
  for select to anon, authenticated
  using (true);

drop policy if exists "content: editors update" on public.content_blocks;
create policy "content: editors update" on public.content_blocks
  for update to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')))
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "content: super admins insert" on public.content_blocks;
create policy "content: super admins insert" on public.content_blocks
  for insert to authenticated
  with check ((select private.has_admin_role('super_admin')));

drop policy if exists "content: super admins delete" on public.content_blocks;
create policy "content: super admins delete" on public.content_blocks
  for delete to authenticated
  using ((select private.has_admin_role('super_admin')));

drop policy if exists "committee: read published" on public.committee_members;
create policy "committee: read published" on public.committee_members
  for select to anon, authenticated
  using (is_published or (select private.is_admin()));

drop policy if exists "committee: editors insert" on public.committee_members;
create policy "committee: editors insert" on public.committee_members
  for insert to authenticated
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "committee: editors update" on public.committee_members;
create policy "committee: editors update" on public.committee_members
  for update to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')))
  with check ((select private.has_admin_role('super_admin', 'editor')));

drop policy if exists "committee: editors delete" on public.committee_members;
create policy "committee: editors delete" on public.committee_members
  for delete to authenticated
  using ((select private.has_admin_role('super_admin', 'editor')));

-- ---------------------------------------------------------------------
-- Policies — submissions (read-only for admins; writes via functions only)
-- ---------------------------------------------------------------------
drop policy if exists "teams: admins read" on public.teams;
create policy "teams: admins read" on public.teams
  for select to authenticated using ((select private.is_admin()));

drop policy if exists "team members: admins read" on public.team_members;
create policy "team members: admins read" on public.team_members
  for select to authenticated using ((select private.is_admin()));

drop policy if exists "abstracts: admins read" on public.abstract_submissions;
create policy "abstracts: admins read" on public.abstract_submissions
  for select to authenticated using ((select private.is_admin()));

drop policy if exists "projects: admins read" on public.project_submissions;
create policy "projects: admins read" on public.project_submissions
  for select to authenticated using ((select private.is_admin()));

drop policy if exists "project faculties: admins read" on public.project_faculties;
create policy "project faculties: admins read" on public.project_faculties
  for select to authenticated using ((select private.is_admin()));

drop policy if exists "status history: admins read" on public.submission_status_history;
create policy "status history: admins read" on public.submission_status_history
  for select to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------------
-- Policies — admin users
-- ---------------------------------------------------------------------
drop policy if exists "admin users: read self or super admin" on public.admin_users;
create policy "admin users: read self or super admin" on public.admin_users
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_admin_role('super_admin')));

drop policy if exists "admin users: super admins insert" on public.admin_users;
create policy "admin users: super admins insert" on public.admin_users
  for insert to authenticated
  with check ((select private.has_admin_role('super_admin')));

drop policy if exists "admin users: super admins update" on public.admin_users;
create policy "admin users: super admins update" on public.admin_users
  for update to authenticated
  using ((select private.has_admin_role('super_admin')))
  with check ((select private.has_admin_role('super_admin')));

drop policy if exists "admin users: super admins delete" on public.admin_users;
create policy "admin users: super admins delete" on public.admin_users
  for delete to authenticated
  using ((select private.has_admin_role('super_admin')));
