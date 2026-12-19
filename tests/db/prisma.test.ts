import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { Client } from "pg";
import { abstractPayload, DB_URL, FACULTY, THEME } from "./helpers";
import { dbAsAnon, dbAsService, dbAsUser, type Db } from "@/lib/db";
import { poolConfig } from "@/lib/db/client";
import { dbError } from "@/lib/db/errors";
import { callFunction, FUNCTIONS } from "@/lib/db/functions";
import { getCommittee, getContent, getFaculties, getSettings, getThemes } from "@/lib/data/public";
import { listSubmissions } from "@/lib/data/admin";
import { fromDbDate, toDbDate } from "@/lib/format";

/**
 * The website's own database code (src/lib/db, src/lib/data) and the seeder,
 * against a new database: migrations applied, prisma/seed.ts run. The website
 * connects like on Supabase, as a login that is not a superuser.
 */
const DATABASE = "iusf_prisma_test";
const urlFor = (database: string, user?: string) => {
  const url = new URL(DB_URL);
  url.pathname = `/${database}`;
  if (user) url.username = url.password = user;
  return url.toString();
};

let admin: Client; // superuser, for preparing and checking
const users = { superAdmin: randomUUID(), editor: randomUUID(), reviewer: randomUUID(), student: randomUUID() };

const seed = () =>
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/seed.ts"], {
    env: { ...process.env, DATABASE_URL: urlFor(DATABASE) },
    encoding: "utf8",
  });
const count = async (table: string) => (await admin.query(`select count(*)::int as n from public.${table}`)).rows[0].n as number;
const failure = async (query: Promise<unknown>) => {
  try {
    await query;
  } catch (e) {
    return dbError("test", e);
  }
  throw new Error("the query was expected to fail");
};

beforeAll(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // dbError logs every failure
  const server = new Client({ connectionString: DB_URL });
  await server.connect();
  await server.query(`drop database if exists ${DATABASE} with (force)`);
  await server.query(`create database ${DATABASE}`);
  // Supabase uses UTC unless someone changes it; stored times must not depend on that.
  await server.query(`alter database ${DATABASE} set timezone to 'Africa/Cairo'`);
  await server.end();

  admin = new Client({ connectionString: urlFor(DATABASE) });
  await admin.connect();
  await admin.query("set client_min_messages = warning");
  const migrations = fs.readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
  for (const file of ["tests/db/supabase-stub.sql", ...migrations.map((f) => `supabase/migrations/${f}`)]) {
    await admin.query(fs.readFileSync(file, "utf8"));
  }
  // Supabase's "postgres" login: no superuser, but a member of the three API roles.
  await admin.query(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'iusf_app') then
      create role iusf_app login nosuperuser bypassrls password 'iusf_app';
    end if; end $$`);
  await admin.query("grant anon, authenticated, service_role to iusf_app");
  process.env.DATABASE_URL = urlFor(DATABASE, "iusf_app");

  seed();
  for (const [name, id] of Object.entries(users)) {
    await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${name}@test.local`]);
  }
  await admin.query(
    `insert into public.admin_users (user_id, email, role) values
       ($1, 'super_admin@test.local', 'super_admin'), ($2, 'editor@test.local', 'conference_admin'), ($3, 'reviewer@test.local', 'reviewer')`,
    [users.superAdmin, users.editor, users.reviewer],
  );
  await admin.query("insert into public.admin_user_faculties (user_id, faculty_id) values ($1, $2)", [users.editor, FACULTY.cs]);
}, 60_000);

afterAll(async () => {
  await admin?.end();
  const server = new Client({ connectionString: DB_URL });
  await server.connect();
  await server.query(`drop database if exists ${DATABASE} with (force)`);
  await server.end();
});

// ---------------------------------------------------------------------------
describe("Prisma and the SQL migrations describe the same database", () => {
  it("every table and column is in schema.prisma, with the same type and nullability", async () => {
    const types: Record<string, string> = {
      String: "text",
      Int: "integer",
      BigInt: "bigint",
      Boolean: "boolean",
      Json: "jsonb",
      SubmissionStatus: "submission_status",
      "@db.Uuid": "uuid",
      "@db.SmallInt": "smallint",
      "@db.Date": "date",
      "@db.Timestamptz(6)": "timestamp with time zone",
    };
    const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
    const prisma: Record<string, string[]> = {};
    for (const [, body] of schema.matchAll(/^model \w+ \{\r?\n([\s\S]*?)^\}/gm)) {
      const columns = [];
      for (const [, name, type, list = "", optional, rest] of body.matchAll(/^  (\w+) +(\w+)(\[\])?(\?)?(.*)$/gm)) {
        const sql = types[rest.match(/@db\.\w+(\(\d+\))?/)?.[0] ?? type]; // undefined: a relation, not a column
        if (sql) columns.push(`${name} ${sql}${list}${optional ? "" : " not null"}`);
      }
      prisma[body.match(/@@map\("(\w+)"\)/)![1]] = columns.sort();
    }

    const { rows } = await admin.query(
      `select c.relname as "table",
              a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end as "column"
         from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`,
    );
    const database: Record<string, string[]> = {};
    for (const row of rows) (database[row.table] ??= []).push(row.column);
    for (const columns of Object.values(database)) columns.sort();

    expect(Object.keys(database).length).toBe(21);
    expect(prisma).toEqual(database);
  });

  it("every function in src/lib/db/functions.ts exists with the same arguments and result", async () => {
    const { rows } = await admin.query(
      `select p.proname as name, format_type(p.prorettype, null) as returns, p.proargnames as args,
              array(select format_type(t, null) from unnest(p.proargtypes) with ordinality as x(t, i) order by i) as types
         from pg_proc p where p.pronamespace = 'public'::regnamespace`,
    );
    const database = Object.fromEntries(
      rows
        .filter((f) => f.name in FUNCTIONS)
        .map((f) => [f.name, { returns: f.returns, args: Object.fromEntries((f.args ?? []).map((a: string, i: number) => [a, f.types[i]])) }]),
    );
    expect(database).toEqual(FUNCTIONS);
  });
});

// ---------------------------------------------------------------------------
describe("prisma/seed.ts", () => {
  it("fills a new database with the initial content", async () => {
    expect(await count("faculties")).toBe(8);
    expect(await count("themes")).toBe(44);
    expect(await count("committee_members")).toBe(6);
    expect(await count("content_blocks")).toBe(9);
    expect(await getSettings()).toMatchObject({
      conference_name_ar: "منتدى جامعة الابتكار الطلابي",
      start_date: "2027-04-20",
      end_date: "2027-04-20",
      abstract_deadline: "2027-03-20T21:59:59.000Z", // 23:59:59 in Cairo
      project_deadline: null, // the same deadline for both forms
      logo_url: expect.stringMatching(/^https:\/\/iu\.edu\.eg\//),
    });
    const { rows } = await admin.query("select abstract_deadline from public.site_settings");
    expect(rows[0].abstract_deadline).toEqual(new Date("2027-03-20T21:59:59Z"));
    expect((await getFaculties()).map((f) => f.slug)).toEqual([
      "physical-therapy",
      "arts",
      "nursing",
      "computers-it",
      "engineering",
      "business-economics",
      "dentistry",
      "pharmacy",
    ]);
    const themes = await getThemes();
    const perFaculty = (await getFaculties()).map((f) => [f.slug, themes.filter((t) => t.faculty_id === f.id).length]);
    expect(Object.fromEntries(perFaculty)).toEqual({
      "computers-it": 6,
      engineering: 5,
      "physical-therapy": 5,
      dentistry: 5,
      pharmacy: 4,
      nursing: 4,
      "business-economics": 5,
      arts: 6,
    });
    expect(new Set(themes.map((t) => t.title_ar)).size).toBe(themes.length);
    expect(themes.find((t) => t.id === THEME.cs1)?.areas_en).toEqual([
      "Artificial intelligence",
      "Machine learning",
      "Data science",
      "Intelligent decision-making",
    ]);
  });

  it("keeps dashboard edits and adds nothing twice", async () => {
    await admin.query("update public.faculties set name_en = 'Edited name' where id = $1", [FACULTY.cs]);
    expect(seed()).toContain("settings 0, faculties 0, themes 0, committee members 0, texts 0");
    expect((await getFaculties()).find((f) => f.id === FACULTY.cs)?.name_en).toBe("Edited name");
    expect(await count("themes")).toBe(44);
  });
});

// ---------------------------------------------------------------------------
describe("role-scoped clients", () => {
  const whoAmI = async (db: Db) =>
    (await db.$queryRaw<{ who: string }[]>`select current_user || ':' || coalesce(auth.uid()::text, '-') as who`)[0].who;

  it("never mix up people, also when many queries share a few connections", async () => {
    const ids = Array.from({ length: 25 }, () => randomUUID());
    const result = await Promise.all(ids.flatMap((id) => [whoAmI(dbAsUser(id)), whoAmI(dbAsAnon()), whoAmI(dbAsService())]));
    expect(result).toEqual(ids.flatMap((id) => [`authenticated:${id}`, "anon:-", "service_role:-"]));
  });

  it("show visitors published content only", async () => {
    await admin.query("update public.themes set is_published = false where id = $1", [THEME.cs1]);
    await admin.query("update public.faculties set is_published = false where id = $1", [FACULTY.eng]);
    expect((await getFaculties()).map((f) => f.id)).not.toContain(FACULTY.eng);
    const themes = (await getThemes()).map((t) => t.id);
    expect(themes).toHaveLength(44 - 1 - 5); // the theme, and the five of the hidden faculty
    expect(themes).not.toContain(THEME.cs1);

    // A relation is limited the same way; an editor sees everything.
    const themesOf = async (db: Db) =>
      (await db.faculty.findUnique({ where: { id: FACULTY.cs }, include: { themes: true } }))?.themes.length;
    expect(await themesOf(dbAsAnon())).toBe(5);
    expect(await themesOf(dbAsUser(users.editor))).toBe(6);
    await admin.query("update public.themes set is_published = true where id = $1", [THEME.cs1]);
    await admin.query("update public.faculties set is_published = true where id = $1", [FACULTY.eng]);

    expect(await getCommittee()).toHaveLength(6);
    expect((await getContent())["footer.about"].value_ar).toMatch(/منتدى جامعة الابتكار/);
  });

  it("keep submissions and admins out of reach", async () => {
    for (const db of [dbAsAnon(), dbAsUser(users.student), dbAsUser(users.superAdmin)]) {
      expect((await failure(db.teamMember.findMany())).code).toBe("42501");
      expect((await failure(db.abstractSubmission.deleteMany())).code).toBe("42501");
    }
    expect((await failure(dbAsAnon().adminUser.findMany())).code).toBe("42501");
    expect(await dbAsUser(users.student).adminUser.findMany()).toEqual([]);
    expect((await failure(callFunction(dbAsAnon(), "check_rate_limit", { p_key: "x", p_max: 1, p_window_seconds: 60 }))).code).toBe("42501");
  });

  it("let admins change only what their role allows", async () => {
    const setting = { where: { id: 1 }, data: { academic_year: "2026/2027" } };
    expect(await dbAsUser(users.student).siteSettings.updateMany(setting)).toEqual({ count: 0 });
    expect(await dbAsUser(users.reviewer).siteSettings.updateMany(setting)).toEqual({ count: 0 });
    expect(await dbAsUser(users.editor).siteSettings.updateMany(setting)).toEqual({ count: 1 });
    const row = await dbAsUser(users.editor).siteSettings.findUnique({ where: { id: 1 } });
    expect(row?.updated_by).toBe(users.editor); // set by the database from the signed-in user

    const theme = { title_en: "Draft theme", title_ar: "محور جديد", faculty_id: FACULTY.cs, is_published: false };
    expect((await failure(dbAsUser(users.reviewer).theme.create({ data: theme }))).code).toBe("42501");
    const editor = dbAsUser(users.editor);
    const { id } = await editor.theme.create({ data: theme });
    expect(await editor.theme.deleteMany({ where: { id } })).toEqual({ count: 1 });

    const invited = randomUUID();
    await admin.query("insert into auth.users (id, email) values ($1, 'invited@test.local')", [invited]);
    const save = (db: Db, role: string) =>
      db.adminUser.upsert({
        where: { user_id: invited },
        create: { user_id: invited, email: "invited@test.local", role },
        update: { role },
      });
    expect((await failure(save(dbAsUser(users.editor), "super_admin"))).code).toBe("42501");
    expect((await save(dbAsUser(users.superAdmin), "reviewer")).role).toBe("reviewer");
    expect((await save(dbAsUser(users.superAdmin), "read_only")).role).toBe("read_only");

    // The faculties of an admin are written by admin_save_user only.
    const grant = { user_id: users.reviewer, faculty_id: FACULTY.cs };
    for (const db of [dbAsUser(users.reviewer), dbAsUser(users.editor), dbAsUser(users.superAdmin)]) {
      expect((await failure(db.adminUserFaculty.createMany({ data: grant }))).code).toBe("42501");
    }
    expect(await dbAsUser(users.editor).adminUserFaculty.count()).toBe(1); // their own
    expect(await dbAsUser(users.reviewer).adminUserFaculty.count()).toBe(0);
    const isNew = await callFunction(dbAsUser(users.superAdmin), "admin_save_user", {
      p_user: invited,
      p_email: "invited@test.local",
      p_full_name: "Invited Person",
      p_role: "read_only",
      p_is_active: true,
      p_assigned_faculty: FACULTY.arts,
      p_allowed_faculties: [FACULTY.nursing, FACULTY.arts],
    });
    expect(isNew).toBe(false);
    const row2 = await dbAsUser(users.superAdmin).adminUser.findUnique({ where: { user_id: invited }, include: { allowed_faculties: true } });
    expect(row2).toMatchObject({ full_name: "Invited Person", assigned_faculty_id: FACULTY.arts });
    expect(row2?.allowed_faculties.map((f) => f.faculty_id).sort()).toEqual([FACULTY.nursing, FACULTY.arts]);
  });
});

// ---------------------------------------------------------------------------
describe("database functions", () => {
  it("save a submission that only permitted admins can list", async () => {
    const payload = abstractPayload({ group_name: "فريق \"الابتكار\" 'A', {B} \\ 100%" });
    const saved = await callFunction(dbAsService(), "submit_abstract", { payload });
    expect(saved).toMatchObject({ ok: true, duplicate: false });

    const list = await listSubmissions(dbAsUser(users.superAdmin), "abstract", { faculty: FACULTY.cs, search: "الابتكار" });
    expect(list).toMatchObject({ total: 1, rows: [{ group_name: payload.group_name, status: "submitted" }] });
    // Abstracts are for Super Admins: a conference admin gets an empty list and can't change them.
    expect(await listSubmissions(dbAsUser(users.editor), "abstract", { search: "الابتكار" })).toMatchObject({ total: 0, rows: [] });
    const change = { p_type: "abstract", p_ids: [list.rows[0].id], p_status: "under_review" as const };
    expect((await failure(callFunction(dbAsUser(users.editor), "admin_set_status", change))).code).toBe("42501");
    const updated = await callFunction(dbAsUser(users.superAdmin), "admin_set_status", {
      p_type: "abstract",
      p_ids: [list.rows[0].id],
      p_status: "under_review",
    });
    expect(updated).toBe(1);

    expect(await callFunction(dbAsUser(users.student), "admin_my_permissions")).toBeNull();
    expect((await failure(listSubmissions(dbAsUser(users.student), "abstract", {}))).code).toBe("42501");
  });

  it("run without a result", async () => {
    await callFunction(dbAsUser(users.editor), "admin_record_sign_in");
    const { rows } = await admin.query("select last_sign_in_at from public.admin_users where user_id = $1", [users.editor]);
    expect(rows[0].last_sign_in_at).toBeInstanceOf(Date);
    expect((await failure(callFunction(dbAsUser(users.student), "admin_log_event", { p_action: "sign_out" }))).code).toBe("42501");
  });
});

// ---------------------------------------------------------------------------
describe("failures", () => {
  it("come back as the Postgres code and message", async () => {
    const db = dbAsUser(users.editor);
    const change = (data: object, id: string = FACULTY.cs) => failure(db.faculty.updateMany({ where: { id }, data }));
    expect(await change({ slug: "engineering" })).toEqual({
      code: "23505",
      message: 'duplicate key value violates unique constraint "faculties_slug_key"',
    });
    expect((await change({ slug: "Not a slug" })).code).toBe("23514");
    expect((await change({ sort_order: 99_999_999_999 })).code).toBe("22003");
    expect((await change({ name_en: "a\u0000b" })).code).toBe("22021");
    expect((await change({ name_en: "Name" }, "not-a-uuid")).code).toBe("22P02");
    await callFunction(dbAsService(), "submit_abstract", { payload: abstractPayload() });
    expect((await failure(db.faculty.deleteMany({ where: { id: FACULTY.cs } }))).code).toBe("23503");
  });

  it("are reported when a check fails only at COMMIT, and nothing is saved", async () => {
    const before = await count("teams");
    const team = { group_name: "No members", supervisor_name: "Someone", whatsapp: "01012345678" };
    expect(await failure(dbAsService().team.create({ data: team }))).toEqual({
      code: "23514",
      message: expect.stringMatching(/must have at least one member/),
    });
    expect(await count("teams")).toBe(before);
  });
});

// ---------------------------------------------------------------------------
describe("connection settings", () => {
  const supabase = "postgresql://postgres.abc:p%40ss@aws-0-eu-central-1.pooler.supabase.com:6543/postgres";

  it("encrypts every connection that leaves this machine", () => {
    expect(poolConfig("postgres://postgres@127.0.0.1:54329/x").ssl).toBe(false);
    expect(poolConfig(supabase).ssl).toEqual({ ca: undefined, rejectUnauthorized: false });
    expect(poolConfig(`${supabase}?sslmode=require`).ssl).toEqual({ ca: undefined, rejectUnauthorized: false });
    expect(poolConfig(`${supabase}?sslmode=disable`).ssl).toBe(false);
    expect(poolConfig("postgres://postgres@localhost/x?sslmode=require").ssl).toEqual({ ca: undefined, rejectUnauthorized: false });
  });

  it("checks the server's certificate when one is given or asked for", () => {
    expect(poolConfig(supabase, "PEM").ssl).toEqual({ ca: "PEM", rejectUnauthorized: true });
    expect(poolConfig(`${supabase}?sslmode=verify-full`).ssl).toEqual({ ca: undefined, rejectUnauthorized: true });
    expect(poolConfig(`${supabase}?sslmode=require&pgbouncer=true`).connectionString).toBe(`${supabase}?pgbouncer=true`);
  });

  it("rejects an unusable value without repeating the password", () => {
    for (const bad of [
      "postgres://postgres:se#cret@host:5432/x",
      "postgres://postgres:p@1234#se#cret@host:5432/x", // parses, with "1234" as the host
      "postgres://postgres:100%se#cret@host:5432/x",
      "postgres://postgres:100%^secret@host:5432/x", // parses, with another password
      "https://abc.supabase.co/se#cret",
      "se#cret",
    ]) {
      expect(() => poolConfig(bad)).toThrow(/^DATABASE_URL is not a valid postgresql(?!.*cret)/);
    }
    expect(poolConfig("postgres://postgres:p%401234%23%24%25%5E@localhost/x").connectionString).toContain(":p%401234%23%24%25%5E@");
  });
});

describe("dates and times", () => {
  it("are the same moment for Prisma and for the database, whatever its time zone", async () => {
    const stored = async () => (await admin.query("select abstract_deadline from public.site_settings")).rows[0].abstract_deadline;
    const deadline = new Date("2027-03-01T21:59:59Z");
    await dbAsUser(users.editor).siteSettings.updateMany({ where: { id: 1 }, data: { abstract_deadline: deadline } });
    expect(await stored()).toEqual(deadline);
    await admin.query("update public.site_settings set abstract_deadline = '2027-08-02T12:00:00+03:00'");
    expect((await getSettings()).abstract_deadline).toBe("2027-08-02T09:00:00.000Z");
  });

  it("keep the same day both ways and refuse days that do not exist", async () => {
    expect(fromDbDate(toDbDate("2027-04-18"))).toBe("2027-04-18");
    for (const bad of ["2027-02-30", "2027-13-01", "2027", "tomorrow", "99999-01-0"]) expect(toDbDate(bad)).toBeNull();
    await dbAsUser(users.editor).siteSettings.updateMany({ where: { id: 1 }, data: { start_date: toDbDate("2027-04-18") } });
    expect((await admin.query("select start_date::text from public.site_settings")).rows[0].start_date).toBe("2027-04-18");
    expect((await getSettings()).start_date).toBe("2027-04-18");
  });
});
