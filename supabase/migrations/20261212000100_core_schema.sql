-- =====================================================================
-- IUSF 2027 — Core schema
-- Faculties, themes, conference settings, CMS content, committee,
-- teams, team members, abstract & project submissions, status history,
-- admin users.
-- =====================================================================

-- Only core PostgreSQL features are used (gen_random_uuid, sha256), so no
-- extension is required.

-- Schema for internal helpers that must never be exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------
do $$ begin
  create type public.submission_status as enum
    ('submitted', 'under_review', 'accepted', 'rejected', 'needs_revision');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.admin_role as enum ('super_admin', 'editor', 'reviewer');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Faculties
-- ---------------------------------------------------------------------
create table if not exists public.faculties (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique
                   check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  name_en          text not null check (length(btrim(name_en)) between 2 and 200),
  name_ar          text not null check (length(btrim(name_ar)) between 2 and 200),
  short_name_en    text check (short_name_en is null or length(short_name_en) <= 60),
  short_name_ar    text check (short_name_ar is null or length(short_name_ar) <= 60),
  intro_en         text not null default '',       -- one-paragraph card introduction
  intro_ar         text not null default '',
  description_en   text not null default '',       -- faculty page introduction
  description_ar   text not null default '',
  participation_en text not null default '',       -- participation & evaluation notes
  participation_ar text not null default '',
  dean_name_en     text,
  dean_name_ar     text,
  icon             text not null default 'book'
                   check (icon in ('cpu','cog','activity','tooth','pill','heart-pulse','briefcase','palette','book','flask','globe','users')),
  banner_url       text check (banner_url is null or banner_url ~* '^https?://'),
  card_image_url   text check (card_image_url is null or card_image_url ~* '^https?://'),
  sort_order       integer not null default 0,
  is_published     boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists faculties_sort_idx on public.faculties (sort_order, name_en);

drop trigger if exists faculties_touch on public.faculties;
create trigger faculties_touch before update on public.faculties
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Themes
--   faculty_id IS NULL  -> official conference-wide theme (flyer)
--   faculty_id NOT NULL -> faculty research / applied research theme
-- ---------------------------------------------------------------------
create table if not exists public.themes (
  id             uuid primary key default gen_random_uuid(),
  faculty_id     uuid references public.faculties (id) on delete cascade,
  title_en       text not null check (length(btrim(title_en)) between 2 and 400),
  title_ar       text not null check (length(btrim(title_ar)) between 2 and 400),
  description_en text,
  description_ar text,
  areas_en       text[] not null default '{}',   -- research areas / possible applications
  areas_ar       text[] not null default '{}',
  sort_order     integer not null default 0,
  is_published   boolean not null default true,
  needs_review   boolean not null default false,  -- content flagged for administrative review
  review_note    text,
  source_ref     text,                            -- provenance (e.g. "proj.docx p.3 image 4")
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists themes_faculty_idx on public.themes (faculty_id, sort_order);
create index if not exists themes_published_idx on public.themes (is_published) where is_published;

drop trigger if exists themes_touch on public.themes;
create trigger themes_touch before update on public.themes
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Conference settings (singleton row id = 1)
-- ---------------------------------------------------------------------
create table if not exists public.site_settings (
  id                     smallint primary key default 1 check (id = 1),
  short_name             text not null default 'IUSF 2027',
  conference_name_en     text not null,
  conference_name_ar     text not null,
  tagline_en             text not null default '',
  tagline_ar             text not null default '',
  university_name_en     text not null default 'Innovation University',
  university_name_ar     text not null default 'جامعة الابتكار',
  university_url         text check (university_url is null or university_url ~* '^https?://'),
  academic_year          text,
  start_date             date,
  end_date               date,
  abstract_deadline      timestamptz,
  project_deadline       timestamptz,
  submissions_open       boolean not null default true,
  abstract_word_limit    integer not null default 250 check (abstract_word_limit between 50 and 3000),
  project_word_limit     integer not null default 250 check (project_word_limit between 50 and 3000),
  min_team_members       integer not null default 1 check (min_team_members between 1 and 50),
  max_team_members       integer check (max_team_members is null or max_team_members between 1 and 50),
  require_video_url      boolean not null default false,
  require_github_url     boolean not null default false,
  venue_en               text,
  venue_ar               text,
  contact_email          text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_phone          text,
  address_en             text,
  address_ar             text,
  social_links           jsonb not null default '[]'::jsonb check (jsonb_typeof(social_links) = 'array'),
  logo_url               text check (logo_url is null or logo_url ~* '^https?://'),
  logo_light_url         text check (logo_light_url is null or logo_light_url ~* '^https?://'),
  updated_at             timestamptz not null default now(),
  updated_by             uuid,
  constraint site_settings_dates_chk check (end_date is null or start_date is null or end_date >= start_date),
  constraint site_settings_team_chk check (max_team_members is null or max_team_members >= min_team_members)
);

drop trigger if exists site_settings_touch on public.site_settings;
create trigger site_settings_touch before update on public.site_settings
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Bilingual CMS content blocks (homepage text, guidelines, footer, …)
-- ---------------------------------------------------------------------
create table if not exists public.content_blocks (
  key         text primary key check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'),
  group_name  text not null default 'general',
  label       text not null,
  help_text   text,
  value_en    text not null default '',
  value_ar    text not null default '',
  multiline   boolean not null default true,
  sort_order  integer not null default 0,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

drop trigger if exists content_blocks_touch on public.content_blocks;
create trigger content_blocks_touch before update on public.content_blocks
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Patronage & organising committee (from the flyer)
-- ---------------------------------------------------------------------
create table if not exists public.committee_members (
  id           uuid primary key default gen_random_uuid(),
  group_key    text not null check (group_key in ('patron', 'committee')),
  name_en      text not null check (length(btrim(name_en)) between 2 and 200),
  name_ar      text not null check (length(btrim(name_ar)) between 2 and 200),
  role_en      text not null default '',
  role_ar      text not null default '',
  sort_order   integer not null default 0,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists committee_touch on public.committee_members;
create trigger committee_touch before update on public.committee_members
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Teams & team members (one team snapshot per submission)
-- ---------------------------------------------------------------------
create table if not exists public.teams (
  id              uuid primary key default gen_random_uuid(),
  group_name      text not null check (length(btrim(group_name)) between 2 and 120),
  supervisor_name text not null check (length(btrim(supervisor_name)) between 2 and 120),
  whatsapp        text not null check (whatsapp ~ '^\+?[0-9]{8,15}$'),
  created_at      timestamptz not null default now()
);

create table if not exists public.team_members (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams (id) on delete cascade,
  student_id text not null check (student_id ~ '^[A-Za-z0-9._/-]{2,30}$'),
  full_name  text not null check (length(btrim(full_name)) between 2 and 120),
  is_leader  boolean not null default false,
  position   smallint not null check (position between 1 and 50),
  created_at timestamptz not null default now(),
  constraint team_members_position_uq unique (team_id, position)
);

-- Student IDs are unique within a team (case-insensitive).
create unique index if not exists team_members_student_uq
  on public.team_members (team_id, lower(student_id));
-- At most one leader per team (exactly-one is enforced by the deferred trigger below).
create unique index if not exists team_members_one_leader_uq
  on public.team_members (team_id) where is_leader;
create index if not exists team_members_student_idx on public.team_members (lower(student_id));

-- Exactly one leader and at least one member per team, checked at commit time.
create or replace function private.assert_team_has_one_leader()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_team uuid;
  v_members int;
  v_leaders int;
begin
  if tg_table_name = 'teams' then
    v_team := new.id;
  elsif tg_op = 'DELETE' then
    v_team := old.team_id;
  else
    v_team := new.team_id;
  end if;

  if not exists (select 1 from public.teams t where t.id = v_team) then
    return null; -- team itself was deleted (cascade)
  end if;

  select count(*), count(*) filter (where m.is_leader)
    into v_members, v_leaders
    from public.team_members m
   where m.team_id = v_team;

  if v_members < 1 then
    raise exception 'team % must have at least one member', v_team using errcode = '23514';
  end if;
  if v_leaders <> 1 then
    raise exception 'team % must have exactly one leader (found %)', v_team, v_leaders using errcode = '23514';
  end if;
  return null;
end;
$$;

drop trigger if exists teams_leader_check on public.teams;
create constraint trigger teams_leader_check
  after insert on public.teams
  deferrable initially deferred
  for each row execute function private.assert_team_has_one_leader();

drop trigger if exists team_members_leader_check on public.team_members;
create constraint trigger team_members_leader_check
  after insert or update or delete on public.team_members
  deferrable initially deferred
  for each row execute function private.assert_team_has_one_leader();

-- ---------------------------------------------------------------------
-- Abstract submissions (exactly one faculty)
-- ---------------------------------------------------------------------
create table if not exists public.abstract_submissions (
  id                uuid primary key default gen_random_uuid(),
  reference_code    text not null unique check (reference_code ~ '^IUSF27-A-[0-9A-Z]{6}$'),
  team_id           uuid not null unique references public.teams (id) on delete restrict,
  faculty_id        uuid not null references public.faculties (id) on delete restrict,
  theme_id          uuid not null references public.themes (id) on delete restrict,
  abstract_text     text not null check (length(btrim(abstract_text)) between 1 and 30000),
  word_count        integer not null check (word_count > 0),
  locale            text not null default 'en' check (locale in ('en', 'ar')),
  status            public.submission_status not null default 'submitted',
  admin_notes       text,
  idempotency_key   uuid not null unique,
  content_hash      text not null unique,
  submitted_at      timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  status_changed_at timestamptz,
  status_changed_by uuid
);

create index if not exists abstracts_faculty_idx on public.abstract_submissions (faculty_id);
create index if not exists abstracts_theme_idx on public.abstract_submissions (theme_id);
create index if not exists abstracts_status_idx on public.abstract_submissions (status);
create index if not exists abstracts_submitted_idx on public.abstract_submissions (submitted_at desc);

drop trigger if exists abstracts_touch on public.abstract_submissions;
create trigger abstracts_touch before update on public.abstract_submissions
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Project submissions (one or more faculties)
-- ---------------------------------------------------------------------
create table if not exists public.project_submissions (
  id                uuid primary key default gen_random_uuid(),
  reference_code    text not null unique check (reference_code ~ '^IUSF27-P-[0-9A-Z]{6}$'),
  team_id           uuid not null unique references public.teams (id) on delete restrict,
  theme_id          uuid not null references public.themes (id) on delete restrict,
  title             text not null check (length(btrim(title)) between 3 and 200),
  description       text not null check (length(btrim(description)) between 1 and 30000),
  word_count        integer not null check (word_count > 0),
  video_url         text check (video_url is null or (video_url ~* '^https?://[^\s]+$' and length(video_url) <= 500)),
  github_url        text check (github_url is null or (github_url ~* '^https://(www\.)?github\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+/?$')),
  locale            text not null default 'en' check (locale in ('en', 'ar')),
  status            public.submission_status not null default 'submitted',
  admin_notes       text,
  idempotency_key   uuid not null unique,
  content_hash      text not null unique,
  submitted_at      timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  status_changed_at timestamptz,
  status_changed_by uuid
);

create index if not exists projects_theme_idx on public.project_submissions (theme_id);
create index if not exists projects_status_idx on public.project_submissions (status);
create index if not exists projects_submitted_idx on public.project_submissions (submitted_at desc);

drop trigger if exists projects_touch on public.project_submissions;
create trigger projects_touch before update on public.project_submissions
  for each row execute function private.touch_updated_at();

create table if not exists public.project_faculties (
  project_id uuid not null references public.project_submissions (id) on delete cascade,
  faculty_id uuid not null references public.faculties (id) on delete restrict,
  primary key (project_id, faculty_id)
);
create index if not exists project_faculties_faculty_idx on public.project_faculties (faculty_id);

-- Theme must belong to the abstract's faculty, or be a conference-wide theme.
create or replace function private.assert_abstract_theme()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.themes t
     where t.id = new.theme_id
       and (t.faculty_id is null or t.faculty_id = new.faculty_id)
  ) then
    raise exception 'theme % does not belong to faculty %', new.theme_id, new.faculty_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists abstracts_theme_check on public.abstract_submissions;
create trigger abstracts_theme_check
  before insert or update of faculty_id, theme_id on public.abstract_submissions
  for each row execute function private.assert_abstract_theme();

-- Project must have >= 1 faculty and its theme must belong to one of them (or be conference-wide).
create or replace function private.assert_project_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_project uuid;
begin
  if tg_table_name = 'project_submissions' then
    v_project := new.id;
  elsif tg_op = 'DELETE' then
    v_project := old.project_id;
  else
    v_project := new.project_id;
  end if;

  if not exists (select 1 from public.project_submissions p where p.id = v_project) then
    return null;
  end if;

  if not exists (select 1 from public.project_faculties pf where pf.project_id = v_project) then
    raise exception 'project % must have at least one faculty', v_project using errcode = '23514';
  end if;

  if not exists (
    select 1
      from public.project_submissions p
      join public.themes t on t.id = p.theme_id
     where p.id = v_project
       and (t.faculty_id is null
            or t.faculty_id in (select pf.faculty_id from public.project_faculties pf where pf.project_id = v_project))
  ) then
    raise exception 'project % theme must belong to one of its faculties', v_project using errcode = '23514';
  end if;
  return null;
end;
$$;

drop trigger if exists projects_integrity_check on public.project_submissions;
create constraint trigger projects_integrity_check
  after insert or update of theme_id on public.project_submissions
  deferrable initially deferred
  for each row execute function private.assert_project_integrity();

drop trigger if exists project_faculties_integrity_check on public.project_faculties;
create constraint trigger project_faculties_integrity_check
  after insert or update or delete on public.project_faculties
  deferrable initially deferred
  for each row execute function private.assert_project_integrity();

-- ---------------------------------------------------------------------
-- Status history (audit trail of review decisions)
-- ---------------------------------------------------------------------
create table if not exists public.submission_status_history (
  id              bigint generated always as identity primary key,
  submission_type text not null check (submission_type in ('abstract', 'project')),
  submission_id   uuid not null,
  from_status     public.submission_status,
  to_status       public.submission_status not null,
  note            text check (note is null or length(note) <= 2000),
  changed_by      uuid,
  changed_at      timestamptz not null default now()
);
create index if not exists status_history_submission_idx
  on public.submission_status_history (submission_type, submission_id, changed_at desc);

-- ---------------------------------------------------------------------
-- Admin users (role-based access control on top of Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  role       public.admin_role not null default 'reviewer',
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- ---------------------------------------------------------------------
-- Rate limiting buckets (private, used by the submission endpoints)
-- ---------------------------------------------------------------------
create table if not exists private.rate_limit_hits (
  key    text not null,
  bucket timestamptz not null,
  hits   integer not null default 1,
  primary key (key, bucket)
);
