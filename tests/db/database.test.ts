import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { randomUUID } from "node:crypto";
import {
  abstractPayload,
  asRole,
  connect,
  expectPgError,
  FACULTY,
  projectPayload,
  THEME,
  words,
} from "./helpers";
import { countWords } from "@/lib/validation/text";

let db: Client;
const users = {
  superAdmin: randomUUID(),
  secondSuper: randomUUID(),
  editor: randomUUID(),
  reviewer: randomUUID(),
  student: randomUUID(), // authenticated, but not an admin
  inactive: randomUUID(),
  readOnly: randomUUID(),
};

async function submit(fn: "submit_abstract" | "submit_project", payload: unknown) {
  return asRole(db, "service_role", null, async (q) => {
    const { rows } = await q(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(payload)]);
    return rows[0].r as { ok: boolean; code?: string; field?: string; reference_code?: string; duplicate?: boolean; id?: string; tracking_key?: string | null };
  }, { commit: true });
}

beforeAll(async () => {
  db = await connect();
  for (const [name, id] of Object.entries(users)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${name}@test.local`]);
  }
  await db.query(
    `insert into public.admin_users (user_id, email, role, is_active) values
       ($1, 'superAdmin@test.local', 'super_admin', true),
       ($2, 'editor@test.local', 'conference_admin', true),
       ($3, 'reviewer@test.local', 'reviewer', true),
       ($4, 'inactive@test.local', 'conference_admin', false),
       ($5, 'readOnly@test.local', 'read_only', true)`,
    [users.superAdmin, users.editor, users.reviewer, users.inactive, users.readOnly],
  );
});

afterAll(async () => {
  await db?.end();
});

// ---------------------------------------------------------------------------
// Supabase gives its API roles every right on new tables, and PostgreSQL lets
// everyone call new functions. The migrations must leave only what is listed here.
describe("rights of the API roles", () => {
  it("visitors change no table, signed-in users only those that admins edit", async () => {
    const { rows } = await db.query(
      `select role || ' ' || c.relname || ': ' || string_agg(priv, ' ' order by nr) as rights
         from pg_class c, unnest(array['anon', 'authenticated']) as role,
              unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) with ordinality as p(priv, nr)
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(role, c.oid, priv)
        group by role, c.relname order by role, c.relname`,
    );
    expect(rows.map((r) => r.rights)).toEqual([
      "authenticated admin_roles: INSERT UPDATE DELETE",
      "authenticated admin_users: INSERT UPDATE DELETE",
      "authenticated committee_members: INSERT UPDATE DELETE",
      "authenticated content_blocks: INSERT UPDATE DELETE",
      "authenticated faculties: INSERT UPDATE DELETE",
      "authenticated role_permissions: INSERT UPDATE DELETE",
      "authenticated site_settings: UPDATE",
      "authenticated themes: INSERT UPDATE DELETE",
    ]);
  });

  it("only the permission checks of the private schema can be called", async () => {
    const { rows } = await db.query(
      `select distinct p.proname as name from pg_proc p, unnest(array['anon', 'authenticated']) as role
        where p.pronamespace = 'private'::regnamespace and has_function_privilege(role, p.oid, 'EXECUTE') order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual(["current_admin_role", "has_admin_role", "has_any_permission", "has_permission", "is_admin"]);
  });
});

// ---------------------------------------------------------------------------
describe("public (anon) access", () => {
  it("reads all published faculties and themes", async () => {
    const r = await asRole(db, "anon", null, async (q) => ({
      faculties: (await q("select count(*)::int n from public.faculties")).rows[0].n,
      themes: (await q("select count(*)::int n from public.themes")).rows[0].n,
      settings: (await q("select short_name from public.site_settings")).rows[0].short_name,
      content: (await q("select count(*)::int n from public.content_blocks")).rows[0].n,
    }));
    expect(r.faculties).toBe(8);
    expect(r.themes).toBe(27);
    expect(r.settings).toBe("IUSF 2027");
    expect(r.content).toBeGreaterThan(5);
  });

  it("hides unpublished faculties and their themes", async () => {
    await db.query("begin");
    await db.query("update public.faculties set is_published = false where id = $1", [FACULTY.cs]);
    await db.query("set local role anon");
    const f = await db.query("select count(*)::int n from public.faculties");
    const t = await db.query("select count(*)::int n from public.themes where faculty_id = $1", [FACULTY.cs]);
    await db.query("rollback");
    expect(f.rows[0].n).toBe(7);
    expect(t.rows[0].n).toBe(0);
  });

  it("hides unpublished themes", async () => {
    await db.query("begin");
    await db.query("update public.themes set is_published = false where id = $1", [THEME.cs1]);
    await db.query("set local role anon");
    const t = await db.query("select count(*)::int n from public.themes where id = $1", [THEME.cs1]);
    await db.query("rollback");
    expect(t.rows[0].n).toBe(0);
  });

  it.each([
    "teams",
    "team_members",
    "abstract_submissions",
    "project_submissions",
    "project_faculties",
    "submission_status_history",
    "submission_assignments",
    "submission_reviews",
    "admin_audit_log",
    "admin_users",
  ])("cannot read %s", async (table) => {
    await expectPgError(asRole(db, "anon", null, (q) => q(`select * from public.${table}`)), "42501");
  });

  it("cannot write website content", async () => {
    await expectPgError(
      asRole(db, "anon", null, (q) => q("update public.faculties set name_en = 'x'")),
      "42501",
    );
    await expectPgError(
      asRole(db, "anon", null, (q) =>
        q("insert into public.themes (title_en, title_ar) values ('x1','x1')"),
      ),
      "42501",
    );
  });

  it("cannot call the submission or admin functions directly", async () => {
    const payload = JSON.stringify(abstractPayload());
    for (const role of ["anon", "authenticated"] as const) {
      await expectPgError(
        asRole(db, role, role === "authenticated" ? users.student : null, (q) =>
          q("select public.submit_abstract($1::jsonb)", [payload]),
        ),
        "42501",
      );
    }
    await expectPgError(
      asRole(db, "anon", null, (q) => q("select public.admin_dashboard_stats()")),
      "42501",
    );
    await expectPgError(
      asRole(db, "anon", null, (q) => q("select public.check_rate_limit('x', 1, 60)")),
      "42501",
    );
    await expectPgError(
      asRole(db, "anon", null, (q) => q("select public.track_submission('IUSF27-A-AAAAAA', 'x')")),
      "42501",
    );
  });

  it("cannot reach private schema tables", async () => {
    await expectPgError(
      asRole(db, "anon", null, (q) => q("select * from private.rate_limit_hits")),
      "42501",
    );
  });
});

// ---------------------------------------------------------------------------
describe("submit_abstract", () => {
  it("accepts a valid abstract and returns a reference number", async () => {
    const r = await submit("submit_abstract", abstractPayload());
    expect(r.ok).toBe(true);
    expect(r.duplicate).toBe(false);
    expect(r.reference_code).toMatch(/^IUSF27-A-[2-9A-HJ-NP-Z]{6}$/);
    const row = await db.query(
      `select a.word_count, a.status, t.whatsapp, count(m.*)::int members, count(m.*) filter (where m.is_leader)::int leaders
         from public.abstract_submissions a join public.teams t on t.id = a.team_id
         join public.team_members m on m.team_id = t.id
        where a.reference_code = $1 group by a.word_count, a.status, t.whatsapp`,
      [r.reference_code],
    );
    expect(row.rows[0]).toMatchObject({ word_count: 120, status: "submitted", whatsapp: "+201001234567", members: 2, leaders: 1 });
    const history = await db.query(
      "select to_status from public.submission_status_history where submission_id = $1",
      [r.id],
    );
    expect(history.rows).toEqual([{ to_status: "submitted" }]);
  });

  it("accepts an official conference theme for any faculty", async () => {
    const r = await submit("submit_abstract", abstractPayload({ faculty_id: FACULTY.pt, theme_id: THEME.conf1 }));
    expect(r.ok).toBe(true);
  });

  it("is idempotent for the same form session", async () => {
    const p = abstractPayload();
    const a = await submit("submit_abstract", p);
    const b = await submit("submit_abstract", p);
    expect(b).toMatchObject({ ok: true, duplicate: true, reference_code: a.reference_code });
  });

  it("detects the same content sent again with a new session key", async () => {
    const p = abstractPayload();
    const a = await submit("submit_abstract", p);
    const b = await submit("submit_abstract", { ...p, idempotency_key: randomUUID(), group_name: `  ${p.group_name.toUpperCase()} ` });
    expect(b).toMatchObject({ ok: true, duplicate: true, reference_code: a.reference_code });
  });

  it.each<[string, Record<string, unknown>, string, string]>([
    ["theme from another faculty", { theme_id: THEME.eng1 }, "theme_id", "invalid_theme"],
    ["missing theme", { theme_id: "" }, "theme_id", "required"],
    ["unknown faculty", { faculty_id: randomUUID() }, "faculty_id", "invalid_faculty"],
    ["abstract over the word limit", { abstract: words(251) }, "abstract", "word_limit"],
    ["abstract too short", { abstract: words(9) }, "abstract", "too_short"],
    ["empty abstract", { abstract: "   " }, "abstract", "required"],
    ["invalid WhatsApp number", { whatsapp: "12ab" }, "whatsapp", "invalid_phone"],
    ["missing group name", { group_name: " " }, "group_name", "required"],
    ["missing supervisor", { supervisor_name: "" }, "supervisor_name", "required"],
    ["no members", { members: [] }, "members", "too_few"],
    [
      "two leaders",
      { members: [{ student_id: "A100", full_name: "One", is_leader: true }, { student_id: "A101", full_name: "Two", is_leader: true }] },
      "members",
      "single_leader",
    ],
    [
      "no leader",
      { members: [{ student_id: "A100", full_name: "One", is_leader: false }] },
      "members",
      "leader_required",
    ],
    [
      "duplicate student IDs (case-insensitive)",
      { members: [{ student_id: "ab-12", full_name: "One", is_leader: true }, { student_id: "AB-12", full_name: "Two", is_leader: false }] },
      "members",
      "duplicate_student_id",
    ],
    [
      "invalid student ID",
      { members: [{ student_id: "x", full_name: "One", is_leader: true }] },
      "members.0.student_id",
      "invalid_student_id",
    ],
    [
      "missing member name",
      { members: [{ student_id: "A100", full_name: "", is_leader: true }] },
      "members.0.full_name",
      "required",
    ],
    ["missing idempotency key", { idempotency_key: "nope" }, "form", "invalid_payload"],
  ])("rejects %s", async (_label, overrides, field, code) => {
    const r = await submit("submit_abstract", abstractPayload(overrides));
    expect(r).toMatchObject({ ok: false, field, code });
  });

  it("counts exactly 250 words as within the limit (Arabic text, mixed whitespace)", async () => {
    const arabic = Array.from({ length: 250 }, (_, i) => (i % 3 === 0 ? "الابتكار\n" : i % 3 === 1 ? "والاستدامة " : "بحث\t")).join("");
    expect(countWords(arabic)).toBe(250);
    const r = await submit("submit_abstract", abstractPayload({ abstract: arabic }));
    expect(r.ok).toBe(true);
  });

  it("enforces the deadline, the open/closed switch and team-size limits from settings", async () => {
    await db.query("update public.site_settings set abstract_deadline = now() - interval '1 minute'");
    expect(await submit("submit_abstract", abstractPayload())).toMatchObject({ ok: false, code: "deadline_passed" });
    await db.query("update public.site_settings set abstract_deadline = now() + interval '1 day', submissions_open = false");
    expect(await submit("submit_abstract", abstractPayload())).toMatchObject({ ok: false, code: "submissions_closed" });
    await db.query("update public.site_settings set submissions_open = true, max_team_members = 1");
    expect(await submit("submit_abstract", abstractPayload())).toMatchObject({ ok: false, code: "too_many" });
    await db.query("update public.site_settings set max_team_members = null, min_team_members = 3");
    expect(await submit("submit_abstract", abstractPayload())).toMatchObject({ ok: false, code: "too_few" });
    await db.query("update public.site_settings set min_team_members = 1, abstract_deadline = '2027-02-01 23:59:59+02'");
  });

  it("matches the JavaScript word counter", async () => {
    const samples = ["", "  one ", "a\nb\tc", "مرحبا  بالعالم", "x y​z", "  الذكاء الاصطناعي — AI  "];
    for (const s of samples) {
      const { rows } = await db.query("select private.word_count($1) n", [s]);
      expect(rows[0].n).toBe(countWords(s));
    }
  });
});

// ---------------------------------------------------------------------------
describe("submit_project", () => {
  it("accepts a multi-faculty project and normalises the GitHub URL", async () => {
    const r = await submit("submit_project", projectPayload());
    expect(r.ok).toBe(true);
    expect(r.reference_code).toMatch(/^IUSF27-P-[2-9A-HJ-NP-Z]{6}$/);
    const row = await db.query(
      `select p.github_url, p.locale, array_agg(pf.faculty_id order by pf.faculty_id) faculties
         from public.project_submissions p join public.project_faculties pf on pf.project_id = p.id
        where p.reference_code = $1 group by p.github_url, p.locale`,
      [r.reference_code],
    );
    expect(row.rows[0].github_url).toBe("https://github.com/iusf/energy-monitor");
    expect(row.rows[0].locale).toBe("ar");
    expect(row.rows[0].faculties.sort()).toEqual([FACULTY.cs, FACULTY.eng].sort());
  });

  it.each<[string, Record<string, unknown>, string, string]>([
    ["no faculties", { faculty_ids: [] }, "faculty_ids", "required"],
    ["repeated faculty", { faculty_ids: [FACULTY.cs, FACULTY.cs] }, "faculty_ids", "invalid_faculty"],
    ["theme outside the selected faculties", { theme_id: THEME.pharmacy2 }, "theme_id", "invalid_theme"],
    ["invalid GitHub URL", { github_url: "https://gitlab.com/a/b" }, "github_url", "invalid_github"],
    ["invalid video URL", { video_url: "ftp://video" }, "video_url", "invalid_url"],
    ["missing title", { title: "  " }, "title", "required"],
    ["description over the limit", { description: words(251) }, "description", "word_limit"],
  ])("rejects %s", async (_label, overrides, field, code) => {
    const r = await submit("submit_project", projectPayload(overrides));
    expect(r).toMatchObject({ ok: false, field, code });
  });

  it("makes video and GitHub links mandatory when configured", async () => {
    expect((await submit("submit_project", projectPayload({ video_url: "", github_url: "" }))).ok).toBe(true);
    await db.query("update public.site_settings set require_video_url = true, require_github_url = true");
    expect(await submit("submit_project", projectPayload({ video_url: "" }))).toMatchObject({ field: "video_url", code: "required" });
    expect(await submit("submit_project", projectPayload({ github_url: "" }))).toMatchObject({ field: "github_url", code: "required" });
    await db.query("update public.site_settings set require_video_url = false, require_github_url = false");
  });
});

// ---------------------------------------------------------------------------
describe("database integrity constraints (defence in depth)", () => {
  it("rejects a team with two leaders even when written directly", async () => {
    await expectPgError(
      asRole(db, "service_role", null, async (q) => {
        const t = await q("insert into public.teams (group_name, supervisor_name, whatsapp) values ('G1','S1','+201001234567') returning id");
        await q("insert into public.team_members (team_id, student_id, full_name, is_leader, position) values ($1,'X1','Ann',true,1),($1,'X2','Bob',true,2)", [t.rows[0].id]);
      }),
      "23505",
    );
  });

  it("rejects a team without a leader at commit time", async () => {
    await expectPgError(
      asRole(db, "service_role", null, async (q) => {
        const t = await q("insert into public.teams (group_name, supervisor_name, whatsapp) values ('G1','S1','+201001234567') returning id");
        await q("insert into public.team_members (team_id, student_id, full_name, is_leader, position) values ($1,'X1','Ann',false,1)", [t.rows[0].id]);
      }),
      /exactly one leader/,
    );
  });

  it("rejects duplicate student IDs in one team", async () => {
    await expectPgError(
      asRole(db, "service_role", null, async (q) => {
        const t = await q("insert into public.teams (group_name, supervisor_name, whatsapp) values ('G1','S1','+201001234567') returning id");
        await q("insert into public.team_members (team_id, student_id, full_name, is_leader, position) values ($1,'abc1','Ann',true,1),($1,'ABC1','Bob',false,2)", [t.rows[0].id]);
      }),
      "23505",
    );
  });

  it("rejects an abstract whose theme belongs to another faculty", async () => {
    await expectPgError(
      asRole(db, "service_role", null, async (q) => {
        const t = await q("insert into public.teams (group_name, supervisor_name, whatsapp) values ('G1','S1','+201001234567') returning id");
        await q("insert into public.team_members (team_id, student_id, full_name, is_leader, position) values ($1,'X1','Ann',true,1)", [t.rows[0].id]);
        await q(
          `insert into public.abstract_submissions (reference_code, team_id, faculty_id, theme_id, abstract_text, word_count, idempotency_key, content_hash)
           values ('IUSF27-A-ZZZZZZ', $1, $2, $3, 'text', 1, gen_random_uuid(), 'h1')`,
          [t.rows[0].id, FACULTY.cs, THEME.eng1],
        );
      }),
      /does not belong/,
    );
  });
});

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
async function adminCall<T = any>(userId: string, sql: string, params: unknown[] = [], commit = false): Promise<T> {
  return asRole(db, "authenticated", userId, async (q) => (await q(sql, params)).rows[0]?.r as T, { commit });
}

describe("roles and permissions", () => {
  it("a signed-in non-admin sees no submissions and cannot call admin functions", async () => {
    await expectPgError(
      asRole(db, "authenticated", users.student, (q) => q("select * from public.abstract_submissions")),
      "42501",
    );
    for (const fn of ["admin_dashboard_stats()", "admin_list_submissions('abstract')", "admin_reports()", "admin_audit_list()"]) {
      await expectPgError(asRole(db, "authenticated", users.student, (q) => q(`select public.${fn}`)), "42501");
    }
    const updated = await asRole(db, "authenticated", users.student, async (q) =>
      (await q("update public.faculties set name_en = 'Hacked' returning id")).rowCount,
    );
    expect(updated).toBe(0);
    expect(await adminCall(users.student, "select public.admin_my_permissions() r")).toBeNull();
  });

  it("an inactive admin is treated as a non-admin", async () => {
    await expectPgError(
      asRole(db, "authenticated", users.inactive, (q) => q("select public.admin_dashboard_stats()")),
      "42501",
    );
  });

  it("reports each role's effective permissions (super admin has all)", async () => {
    const sup = await adminCall(users.superAdmin, "select public.admin_my_permissions() r");
    expect(sup.permissions).toContain("users.manage");
    expect(sup.permissions).toContain("audit.view");
    const ca = await adminCall(users.editor, "select public.admin_my_permissions() r");
    expect(ca.role).toBe("conference_admin");
    expect(ca.permissions).toContain("submissions.decide");
    expect(ca.permissions).not.toContain("users.manage");
    const rev = await adminCall(users.reviewer, "select public.admin_my_permissions() r");
    expect(rev.permissions).toEqual(["submissions.review"]);
    const ro = await adminCall(users.readOnly, "select public.admin_my_permissions() r");
    expect(ro.permissions.sort()).toEqual(["reports.view", "submissions.view_all"]);
  });

  it("conference admin manages content but not users, roles or the audit log", async () => {
    const r = await asRole(db, "authenticated", users.editor, async (q) => {
      const fac = (await q("update public.faculties set intro_en = intro_en where id = $1 returning id", [FACULTY.pt])).rowCount;
      const theme = (await q("insert into public.themes (faculty_id, title_en, title_ar) values ($1, 'Rehab tech', 'تقنيات التأهيل') returning id", [FACULTY.pt])).rowCount;
      const settings = (await q("update public.site_settings set venue_en = 'Main campus' returning id")).rowCount;
      const content = (await q("update public.content_blocks set value_en = value_en where key = 'home.hero_intro' returning key")).rowCount;
      const updatedBy = (await q("select updated_by from public.site_settings")).rows[0].updated_by;
      return { fac, theme, settings, content, updatedBy };
    });
    expect(r).toEqual({ fac: 1, theme: 1, settings: 1, content: 1, updatedBy: users.editor });
    await expectPgError(
      asRole(db, "authenticated", users.editor, (q) =>
        q("insert into public.admin_users (user_id, email, role) values ($1, 'x@test.local', 'super_admin')", [users.student])),
      "42501",
    );
    await expectPgError(
      asRole(db, "authenticated", users.editor, (q) =>
        q("insert into public.role_permissions (role_key, permission_key) values ('reviewer', 'submissions.export')")),
      "42501",
    );
    await expectPgError(asRole(db, "authenticated", users.editor, (q) => q("select public.admin_audit_list()")), "42501");
  });

  it("reviewer and read-only admins cannot edit website content", async () => {
    for (const u of [users.reviewer, users.readOnly]) {
      const n = await asRole(db, "authenticated", u, async (q) => ({
        content: (await q("update public.content_blocks set value_en = 'x' returning key")).rowCount,
        settings: (await q("update public.site_settings set short_name = 'x' returning id")).rowCount,
        faculties: (await q("update public.faculties set name_en = 'x' returning id")).rowCount,
      }));
      expect(n).toEqual({ content: 0, settings: 0, faculties: 0 });
    }
  });

  it("super admin can customise the permission matrix, but reserved permissions stay with super admins", async () => {
    await asRole(db, "authenticated", users.superAdmin, (q) =>
      q("insert into public.role_permissions (role_key, permission_key) values ('read_only', 'submissions.view_contact')"),
    { commit: true });
    const ro = await adminCall(users.readOnly, "select public.admin_my_permissions() r");
    expect(ro.permissions).toContain("submissions.view_contact");
    await db.query("delete from public.role_permissions where role_key = 'read_only' and permission_key = 'submissions.view_contact'");

    await expectPgError(
      asRole(db, "authenticated", users.superAdmin, (q) =>
        q("insert into public.role_permissions (role_key, permission_key) values ('conference_admin', 'users.manage')")),
      /reserved for super admins/,
    );
    await expectPgError(
      asRole(db, "authenticated", users.superAdmin, (q) => q("delete from public.admin_roles where key = 'reviewer'")),
      /system roles cannot be deleted/,
    );
    const custom = await asRole(db, "authenticated", users.superAdmin, async (q) => {
      await q("insert into public.admin_roles (key, name_en, name_ar, is_system) values ('faculty_coordinator', 'Faculty coordinator', 'منسق الكلية', true)");
      await q("insert into public.role_permissions values ('faculty_coordinator', 'faculties.manage')");
      return (await q("select is_system from public.admin_roles where key = 'faculty_coordinator'")).rows[0].is_system;
    });
    expect(custom).toBe(false); // custom roles can never pose as system roles
  });

  it("a super admin manages admin users but cannot remove the last super admin", async () => {
    await expectPgError(
      asRole(db, "authenticated", users.superAdmin, (q) =>
        q("update public.admin_users set role = 'conference_admin' where user_id = $1", [users.superAdmin])),
      /last active super_admin/,
    );
    const role = await asRole(db, "authenticated", users.superAdmin, async (q) => {
      await q("insert into public.admin_users (user_id, email, role) values ($1, 'secondSuper@test.local', 'super_admin')", [users.secondSuper]);
      return (await q("update public.admin_users set role = 'conference_admin' where user_id = $1 returning role", [users.superAdmin])).rows[0].role;
    });
    expect(role).toBe("conference_admin");
  });

  it("only content managers can upload to the public media bucket", async () => {
    const insert = (q: any) =>
      q("insert into storage.objects (bucket_id, name) values ('public-media', $1)", [`faculties/${randomUUID()}.png`]);
    await expectPgError(asRole(db, "anon", null, insert), "42501");
    await expectPgError(asRole(db, "authenticated", users.reviewer, insert), "42501");
    await expectPgError(asRole(db, "authenticated", users.readOnly, insert), "42501");
    await asRole(db, "authenticated", users.editor, insert);
  });
});

// ---------------------------------------------------------------------------
describe("review workflow: assignments, evaluations, decisions", () => {
  let abs: { id: string; reference_code: string };

  beforeAll(async () => {
    abs = (await submit("submit_abstract", abstractPayload({
      members: [
        { student_id: "REV-7788", full_name: "Lina Reviewcase", is_leader: true },
        { student_id: "REV-7789", full_name: "Omar Second", is_leader: false },
      ],
    }))) as any;
  });

  it("reviewers see nothing until a submission is assigned to them", async () => {
    const before = await adminCall(users.reviewer, "select public.admin_list_submissions('abstract') r");
    expect(before.rows.find((x: any) => x.id === abs.id)).toBeUndefined();
    expect(await adminCall(users.reviewer, "select public.admin_get_submission('abstract', $1) r", [abs.id])).toBeNull();
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_save_review('abstract', $1, 'accept', 8, 'x')", [abs.id])),
      "42501",
    );
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_assign_reviewer('abstract', array[$1]::uuid[], $2)", [abs.id, users.reviewer])),
      "42501",
    );
  });

  it("conference admin assigns; the reviewer then sees it with contact details masked and evaluates it", async () => {
    const options = await adminCall(users.editor, "select public.admin_reviewer_options() r");
    expect(options.some((o: any) => o.user_id === users.reviewer)).toBe(true);
    expect(options.some((o: any) => o.user_id === users.readOnly)).toBe(false);
    await expectPgError(
      asRole(db, "authenticated", users.editor, (q) => q("select public.admin_assign_reviewer('abstract', array[$1]::uuid[], $2)", [abs.id, users.readOnly])),
      /cannot review/,
    );
    const n = await adminCall(users.editor, "select public.admin_assign_reviewer('abstract', array[$1]::uuid[], $2) r", [abs.id, users.reviewer], true);
    expect(n).toBe(1);

    const list = await adminCall(users.reviewer, "select public.admin_list_submissions('abstract', null, null, null, null, 'newest', 25, 0, false, 'all') r");
    expect(list.scope).toBe("mine");
    expect(list.rows.map((x: any) => x.id)).toEqual([abs.id]);
    expect(list.masked).toBe(true);
    expect(list.rows[0].leader.student_id).toBe("RE••••••");
    expect(list.rows[0].whatsapp).not.toContain("1001234");

    const detail = await adminCall(users.reviewer, "select public.admin_get_submission('abstract', $1) r", [abs.id]);
    expect(detail.assigned_to_me).toBe(true);
    expect(detail.contact_masked).toBe(true);
    expect(detail.members[0].student_id).toBe("RE••••••");
    expect(detail.admin_notes).toBeNull();

    // Searching by a student ID must not reveal anything without the contact permission.
    const probe = await adminCall(users.reviewer, "select public.admin_list_submissions('abstract', 'rev-7788') r");
    expect(probe.total).toBe(0);

    await adminCall(users.reviewer, "select public.admin_save_review('abstract', $1, 'minor_revision', 7, 'Clarify the method') r", [abs.id], true);
    await adminCall(users.reviewer, "select public.admin_save_review('abstract', $1, 'accept', 8, 'Updated after second reading') r", [abs.id], true);
    const reviews = await db.query("select recommendation, score from public.submission_reviews where submission_id = $1", [abs.id]);
    expect(reviews.rows).toEqual([{ recommendation: "accept", score: 8 }]);
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_set_status('abstract', array[$1]::uuid[], 'accepted')", [abs.id])),
      "42501",
    );
  });

  it("conference admin sees all reviews, decides, and messages the team", async () => {
    const detail = await adminCall(users.editor, "select public.admin_get_submission('abstract', $1) r", [abs.id]);
    expect(detail.contact_masked).toBe(false);
    expect(detail.members[0].student_id).toBe("REV-7788");
    expect(detail.reviews).toHaveLength(1);
    expect(detail.assignments[0].reviewer_id).toBe(users.reviewer);
    await adminCall(users.editor, "select public.admin_set_status('abstract', array[$1]::uuid[], 'accepted', 'Committee decision') r", [abs.id], true);
    await adminCall(users.editor, "select public.admin_set_team_message('abstract', $1, 'Congratulations! Prepare a 10-minute talk.') r", [abs.id], true);
    const stats = await adminCall(users.editor, "select public.admin_dashboard_stats() r");
    expect(stats.reviews.reviewed).toBeGreaterThanOrEqual(1);
    const reports = await adminCall(users.editor, "select public.admin_reports() r");
    expect(reports.recommendations.accept).toBeGreaterThanOrEqual(1);
    expect(reports.reviewers.some((r: any) => r.assigned >= 1)).toBe(true);
  });

  it("read-only admin can view and report but not modify, export or see contact details", async () => {
    const list = await adminCall(users.readOnly, "select public.admin_list_submissions('abstract') r");
    expect(list.total).toBeGreaterThan(0);
    expect(list.masked).toBe(true);
    expect(await adminCall(users.readOnly, "select public.admin_reports() r")).toBeTruthy();
    for (const sql of [
      "select public.admin_set_status('abstract', array[$1]::uuid[], 'rejected')",
      "select public.admin_set_notes('abstract', $1, 'x')",
      "select public.admin_set_team_message('abstract', $1, 'x')",
      "select public.admin_delete_submission('abstract', $1)",
      "select public.admin_export_submissions('abstract')",
    ]) {
      await expectPgError(asRole(db, "authenticated", users.readOnly, (q) => q(sql, sql.includes("$1") ? [abs.id] : [])), "42501");
    }
  });

  it("exports require the export permission and are written to the audit log", async () => {
    await expectPgError(asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_export_submissions('abstract')")), "42501");
    const exp = await adminCall(users.editor, "select public.admin_export_submissions('abstract') r", [], true);
    expect(exp.rows[0].members.length).toBeGreaterThan(0);
    expect(exp.masked).toBe(false);
    const audit = await adminCall(users.superAdmin, "select public.admin_audit_list(50, 0, 'export') r");
    expect(audit.rows[0].actor_email).toBe("editor@test.local");
    const all = await adminCall(users.superAdmin, "select public.admin_audit_list(200) r");
    const actions = new Set(all.rows.map((x: any) => x.action));
    for (const a of ["assign_reviewer", "status_change", "export"]) expect(actions.has(a)).toBe(true);
  });

  it("only super admins delete submissions (assignments and reviews go too)", async () => {
    await expectPgError(asRole(db, "authenticated", users.editor, (q) => q("select public.admin_delete_submission('abstract', $1)", [abs.id])), "42501");
    expect(await adminCall(users.superAdmin, "select public.admin_delete_submission('abstract', $1) r", [abs.id], true)).toBe(true);
    const left = await db.query("select (select count(*) from submission_assignments where submission_id = $1)::int a, (select count(*) from submission_reviews where submission_id = $1)::int r", [abs.id]);
    expect(left.rows[0]).toEqual({ a: 0, r: 0 });
  });

  it("lists, filters and searches submissions with full team details for full-access roles", async () => {
    const leaderName = `Unique Leader ${randomUUID().slice(0, 6)}`;
    const sub = await submit("submit_abstract", abstractPayload({
      faculty_id: FACULTY.business,
      theme_id: "a7000000-0000-4000-8000-000000000003",
      members: [
        { student_id: "BUS-001", full_name: leaderName, is_leader: true },
        { student_id: "BUS-002", full_name: "Member Two", is_leader: false },
      ],
    }));
    const proj = await submit("submit_project", projectPayload({ faculty_ids: [FACULTY.business, FACULTY.cs], theme_id: THEME.conf1 }));
    const r = await asRole(db, "authenticated", users.editor, async (q) => ({
      byFaculty: (await q("select public.admin_list_submissions('abstract', null, $1) r", [FACULTY.business])).rows[0].r,
      bySearch: (await q("select public.admin_list_submissions('abstract', $1, null, null, null, 'newest', 25, 0, true) r", [leaderName.toLowerCase()])).rows[0].r,
      byId: (await q("select public.admin_list_submissions('abstract', 'bus-001') r")).rows[0].r,
      unassigned: (await q("select public.admin_list_submissions('abstract', null, null, null, null, 'newest', 100, 0, false, 'unassigned') r")).rows[0].r,
      projects: (await q("select public.admin_list_submissions('project', null, $1) r", [FACULTY.business])).rows[0].r,
      detail: (await q("select public.admin_get_submission('project', $1) r", [proj.id])).rows[0].r,
    }));
    expect(r.byFaculty.rows.every((x: any) => x.faculties[0].id === FACULTY.business)).toBe(true);
    expect(r.bySearch.total).toBe(1);
    expect(r.bySearch.rows[0].leader).toEqual({ student_id: "BUS-001", full_name: leaderName });
    expect(r.bySearch.rows[0].members).toHaveLength(2);
    expect(r.byId.rows.some((x: any) => x.reference_code === sub.reference_code)).toBe(true);
    expect(r.unassigned.rows.some((x: any) => x.reference_code === sub.reference_code)).toBe(true);
    expect(r.projects.rows.some((x: any) => x.reference_code === proj.reference_code)).toBe(true);
    expect(r.detail.faculties).toHaveLength(2);
    expect(r.detail.history[0].to_status).toBe("submitted");
  });
});

// ---------------------------------------------------------------------------
describe("public status tracking", () => {
  async function track(ref: string, key: string | null, sid: string | null = null, phone: string | null = null) {
    return asRole(db, "service_role", null, async (q) =>
      (await q("select public.track_submission($1, $2, $3, $4) r", [ref, key, sid, phone])).rows[0].r, { commit: true });
  }

  it("issues a tracking key that unlocks the status without exposing contact data", async () => {
    const p = abstractPayload({ members: [{ student_id: "TRK-1001", full_name: "Track Leader", is_leader: true }] });
    const s = await submit("submit_abstract", p);
    expect((s as any).tracking_key).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    const ok = await track(s.reference_code!, (s as any).tracking_key.toLowerCase().replace(/-/g, " "));
    expect(ok).toMatchObject({ ok: true, status: "submitted", type: "abstract", member_count: 1 });
    expect(JSON.stringify(ok)).not.toMatch(/TRK-1001|1001234567|whatsapp|student_id/);
    expect(ok.timeline[0].status).toBe("submitted");

    // Leader student ID + WhatsApp number (local format) also works.
    expect(await track(s.reference_code!, null, "trk-1001", "0100 123 4567")).toMatchObject({ ok: true });
    expect(await track(s.reference_code!, null, "TRK-1001", "0100 999 9999")).toMatchObject({ ok: false, code: "not_found" });
    expect(await track(s.reference_code!, "WRNG-WRNG-WRNG")).toMatchObject({ ok: false, code: "not_found" });
    expect(await track("IUSF27-A-ZZZZZZ", "AAAA-BBBB-CCCC")).toMatchObject({ ok: false, code: "not_found" });
    expect(await track("nonsense", "x")).toMatchObject({ ok: false, code: "invalid_reference" });
  });

  it("locks a reference after 8 failed attempts in an hour", async () => {
    const s = await submit("submit_abstract", abstractPayload());
    for (let i = 0; i < 8; i++) await track(s.reference_code!, "BAD0-BAD0-BAD0");
    expect(await track(s.reference_code!, (s as any).tracking_key)).toMatchObject({ ok: false, code: "too_many_attempts" });
  });

  it("re-sending the same form session issues a new key; identical content from elsewhere gets none", async () => {
    const p = abstractPayload();
    const first = (await submit("submit_abstract", p)) as any;
    const replay = (await submit("submit_abstract", p)) as any;
    expect(replay.reference_code).toBe(first.reference_code);
    expect(replay.tracking_key).not.toBe(first.tracking_key);
    expect(await track(first.reference_code, first.tracking_key)).toMatchObject({ ok: false });
    expect(await track(first.reference_code, replay.tracking_key)).toMatchObject({ ok: true });
    const copy = (await submit("submit_abstract", { ...p, idempotency_key: randomUUID() })) as any;
    expect(copy).toMatchObject({ duplicate: true, tracking_key: null });
  });

  it("shows the decision and the message to the team", async () => {
    const s = (await submit("submit_project", projectPayload())) as any;
    await adminCall(users.editor, "select public.admin_set_status('project', array[$1]::uuid[], 'needs_revision') r", [s.id], true);
    await adminCall(users.editor, "select public.admin_set_team_message('project', $1, 'Please add a demo video.') r", [s.id], true);
    expect(await track(s.reference_code, s.tracking_key)).toMatchObject({
      ok: true, status: "needs_revision", team_message: "Please add a demo video.", title: "Smart campus energy monitor",
    });
  });

  it("can be switched off in settings", async () => {
    await db.query("update public.site_settings set tracking_enabled = false");
    expect(await track("IUSF27-A-AAAAAA", "x")).toMatchObject({ ok: false, code: "tracking_disabled" });
    await db.query("update public.site_settings set tracking_enabled = true");
  });
});

// ---------------------------------------------------------------------------
describe("optional student accounts", () => {
  it("are off by default; when required, a submission must carry the student's account", async () => {
    expect((await submit("submit_abstract", abstractPayload())).ok).toBe(true);
    await db.query("update public.site_settings set require_student_accounts = true");
    expect(await submit("submit_abstract", abstractPayload())).toMatchObject({ ok: false, code: "account_required" });
    const mine = await submit("submit_abstract", abstractPayload({ submitted_by: users.student }));
    expect(mine.ok).toBe(true);
    await db.query("update public.site_settings set require_student_accounts = false");
    const own = await adminCall(users.student, "select public.student_my_submissions() r");
    expect(own.map((x: any) => x.reference_code)).toEqual([mine.reference_code]);
    expect(JSON.stringify(own)).not.toMatch(/whatsapp|student_id/);
    const other = await adminCall(users.reviewer, "select public.student_my_submissions() r");
    expect(other).toEqual([]);
  });

  it("only a super admin can switch student accounts on", async () => {
    await expectPgError(
      asRole(db, "authenticated", users.editor, (q) => q("update public.site_settings set require_student_accounts = true")),
      /only a super admin/,
    );
    await asRole(db, "authenticated", users.superAdmin, async (q) => {
      await q("update public.site_settings set require_student_accounts = true, student_email_domain = 'iu.edu.eg'");
    });
  });

  it("sign-ins, settings changes and forced password changes are tracked", async () => {
    await db.query("update public.admin_users set must_change_password = true where user_id = $1", [users.reviewer]);
    await adminCall(users.reviewer, "select public.admin_record_sign_in() r", [], true);
    expect((await adminCall(users.reviewer, "select public.admin_my_permissions() r")).must_change_password).toBe(true);
    // A temporary password grants no rights until it is changed (also via the API).
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_list_submissions('abstract')")),
      "42501",
    );
    await adminCall(users.reviewer, "select public.admin_password_changed() r", [], true);
    expect((await adminCall(users.reviewer, "select public.admin_my_permissions() r")).must_change_password).toBe(false);
    await asRole(db, "authenticated", users.editor, (q) => q("update public.site_settings set venue_ar = 'الحرم الرئيسي'"), { commit: true });
    const audit = await adminCall(users.superAdmin, "select public.admin_audit_list(200) r");
    const actions = audit.rows.map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(["sign_in", "password_changed", "settings_update"]));
    const settings = audit.rows.find((x: any) => x.action === "settings_update");
    expect(settings.details.fields).toContain("venue_ar");
  });
});

describe("masking helpers", () => {
  it("mask phone numbers and student IDs", async () => {
    const { rows } = await db.query("select private.mask_phone('+201001234567') p, private.mask_phone('01001234567') l, private.mask_id('2023-1101') i");
    expect(rows[0]).toEqual({ p: "+20•••••••567", l: "01••••••567", i: "20••••••" });
  });
});

// ---------------------------------------------------------------------------
describe("rate limiting", () => {
  it("allows up to the limit within one window", async () => {
    const key = `test:${randomUUID()}`;
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      results.push(
        await asRole(db, "service_role", null, async (q) =>
          (await q("select public.check_rate_limit($1, 3, 600) ok", [key])).rows[0].ok, { commit: true }),
      );
    }
    expect(results).toEqual([true, true, true, false]);
  });
});
