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
  // Computers & IT, with every faculty allowed: they see its abstracts and all its projects.
  // "access by faculty" below tests the limits.
  await db.query("update public.admin_users set assigned_faculty_id = $1 where role <> 'super_admin'", [FACULTY.cs]);
  await db.query(
    "insert into public.admin_user_faculties (user_id, faculty_id) select u, f.id from unnest($1::uuid[]) as u, public.faculties f",
    [[users.editor, users.reviewer, users.readOnly, users.inactive]],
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
    expect(r.themes).toBe(44);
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
    "abstract_themes",
    "project_themes",
    "admin_user_faculties",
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

  it("stores every chosen theme, the first in display order as the main one", async () => {
    const r = await submit("submit_abstract", abstractPayload({ theme_ids: [THEME.cs2, THEME.cs1] }));
    expect(r.ok).toBe(true);
    const { rows } = await db.query(
      `select a.theme_id, array(select x.theme_id::text from public.abstract_themes x where x.abstract_id = a.id order by 1) as themes
         from public.abstract_submissions a where a.id = $1`,
      [r.id],
    );
    expect(rows).toEqual([{ theme_id: THEME.cs1, themes: [THEME.cs1, THEME.cs2] }]);
  });

  it.each([
    ["physical therapy", FACULTY.pt, THEME.pt1],
    ["nursing", FACULTY.nursing, THEME.nursing4],
    ["arts", FACULTY.arts, THEME.arts6],
  ])("accepts the new themes of %s", async (_label, faculty_id, theme) => {
    expect((await submit("submit_abstract", abstractPayload({ faculty_id, theme_ids: [theme] }))).ok).toBe(true);
  });

  it("still accepts the single theme_id of a page opened before the update", async () => {
    const r = await submit("submit_abstract", abstractPayload({ theme_ids: undefined, theme_id: THEME.cs2 }));
    expect(r.ok).toBe(true);
    const { rows } = await db.query("select theme_id from public.abstract_themes where abstract_id = $1", [r.id]);
    expect(rows).toEqual([{ theme_id: THEME.cs2 }]);
    expect(await submit("submit_abstract", abstractPayload({ theme_ids: undefined, theme_id: THEME.eng1 }))).toMatchObject({ field: "theme_id", code: "invalid_theme" });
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
    ["a theme of another faculty", { theme_ids: [THEME.eng1] }, "theme_ids", "invalid_theme"],
    ["a theme of another faculty among valid ones", { theme_ids: [THEME.cs1, THEME.eng1] }, "theme_ids", "invalid_theme"],
    ["themes kept after changing the faculty", { faculty_id: FACULTY.pt }, "theme_ids", "invalid_theme"],
    ["a conference theme", { theme_ids: [THEME.conf1] }, "theme_ids", "invalid_theme"],
    ["an unknown theme", { theme_ids: [randomUUID()] }, "theme_ids", "invalid_theme"],
    ["something that is no theme id", { theme_ids: ["'; drop table themes; --"] }, "theme_ids", "invalid_theme"],
    ["the same theme twice", { theme_ids: [THEME.cs1, THEME.cs1] }, "theme_ids", "invalid_theme"],
    ["no theme", { theme_ids: [] }, "theme_ids", "required"],
    ["themes that are no list", { theme_ids: THEME.cs1 }, "theme_ids", "required"],
    ["no theme field at all", { theme_ids: undefined }, "theme_id", "required"],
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
    await db.query("update public.site_settings set min_team_members = 1, abstract_deadline = '2027-03-20 23:59:59+02'");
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

  it("stores themes of several faculties, and accepts a single faculty", async () => {
    const themes = [THEME.cs1, THEME.cs2, THEME.eng1, THEME.eng2];
    const r = await submit("submit_project", projectPayload({ theme_ids: themes }));
    expect(r.ok).toBe(true);
    const { rows } = await db.query("select theme_id from public.project_themes where project_id = $1 order by theme_id", [r.id]);
    expect(rows.map((x) => x.theme_id)).toEqual(themes);
    expect((await submit("submit_project", projectPayload({ faculty_ids: [FACULTY.cs], theme_ids: [THEME.cs1] }))).ok).toBe(true);
  });

  it.each<[string, Record<string, unknown>, string, string]>([
    ["no faculties", { faculty_ids: [] }, "faculty_ids", "required"],
    ["repeated faculty", { faculty_ids: [FACULTY.cs, FACULTY.cs] }, "faculty_ids", "invalid_faculty"],
    ["an unknown faculty", { faculty_ids: [FACULTY.cs, randomUUID()] }, "faculty_ids", "invalid_faculty"],
    ["a theme outside the selected faculties", { theme_ids: [THEME.pharmacy2] }, "theme_ids", "invalid_theme"],
    ["a theme of a faculty that was taken away", { faculty_ids: [FACULTY.cs], theme_ids: [THEME.cs1, THEME.eng1] }, "theme_ids", "invalid_theme"],
    ["a conference theme", { theme_ids: [THEME.eng1, THEME.conf1] }, "theme_ids", "invalid_theme"],
    ["the same theme twice", { theme_ids: [THEME.eng1, THEME.eng1] }, "theme_ids", "invalid_theme"],
    ["no theme", { theme_ids: [] }, "theme_ids", "required"],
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

  it("rejects theme rows that do not fit, written directly", async () => {
    const abs = await submit("submit_abstract", abstractPayload());
    const proj = await submit("submit_project", projectPayload({ theme_ids: [THEME.cs1, THEME.eng1] }));
    const direct = (sql: string, params: unknown[]) => asRole(db, "service_role", null, (q) => q(sql, params));
    const addToAbstract = "insert into public.abstract_themes (abstract_id, theme_id) values ($1, $2)";
    await expectPgError(direct(addToAbstract, [abs.id, THEME.eng1]), /does not belong to its faculty/);
    await expectPgError(direct(addToAbstract, [abs.id, THEME.cs1]), "23505");
    await expectPgError(direct(addToAbstract, [abs.id, randomUUID()]), "23503");
    await expectPgError(direct("delete from public.abstract_themes where abstract_id = $1", [abs.id]), /at least one theme/);
    await expectPgError(direct("delete from public.project_themes where project_id = $1", [proj.id]), /at least one theme/);
    await expectPgError(direct("insert into public.project_themes (project_id, theme_id) values ($1, $2)", [proj.id, THEME.pt1]), /must belong to one of its faculties/);
    await expectPgError(direct("delete from public.project_faculties where project_id = $1 and faculty_id = $2", [proj.id, FACULTY.cs]), /must belong to one of its faculties/);
    await expectPgError(direct("delete from public.themes where id = $1", [THEME.cs1]), "23503");
    await expectPgError(direct("update public.themes set faculty_id = $2 where id = $1", [THEME.cs1, FACULTY.eng]), /cannot move to another faculty/);
  });

  it("keeps submissions from before the update that have a conference theme", async () => {
    const s = await submit("submit_abstract", abstractPayload({ faculty_id: FACULTY.pt, theme_ids: [THEME.pt1] }));
    await db.query("begin");
    await db.query("set local session_replication_role = replica"); // as stored by the earlier version, without today's checks
    await db.query("update public.abstract_submissions set theme_id = $2 where id = $1", [s.id, THEME.conf1]);
    await db.query("update public.abstract_themes set theme_id = $2 where abstract_id = $1", [s.id, THEME.conf1]);
    await db.query("commit");
    await adminCall(users.superAdmin, "select public.admin_set_status('abstract', array[$1]::uuid[], 'under_review') r", [s.id], true);
    const detail = await adminCall(users.superAdmin, "select public.admin_get_submission('abstract', $1) r", [s.id]);
    expect(detail).toMatchObject({ status: "under_review", themes: [{ id: THEME.conf1, is_conference: true, faculty_id: null }] });
    const reports = await adminCall(users.superAdmin, "select public.admin_reports() r");
    expect(reports.themes.find((t: any) => t.theme_id === THEME.conf1).abstracts).toBe(1);
    await adminCall(users.superAdmin, "select public.admin_delete_submission('abstract', $1) r", [s.id], true);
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

  it("a super admin manages other admins, never their own access", async () => {
    for (const change of ["role = 'conference_admin'", "is_active = false", `assigned_faculty_id = '${FACULTY.cs}'`]) {
      await expectPgError(
        asRole(db, "authenticated", users.superAdmin, (q) => q(`update public.admin_users set ${change} where user_id = $1`, [users.superAdmin])),
        /own access/,
      );
    }
    await expectPgError(
      asRole(db, "authenticated", users.superAdmin, (q) => q("delete from public.admin_users where user_id = $1", [users.superAdmin])),
      /own access/,
    );
    const role = await asRole(db, "authenticated", users.superAdmin, async (q) => {
      await q("insert into public.admin_users (user_id, email, role) values ($1, 'secondSuper@test.local', 'super_admin')", [users.secondSuper]);
      await q("update public.admin_users set full_name = 'New name' where user_id = $1", [users.superAdmin]); // the name gives no access
      return (await q("update public.admin_users set role = 'conference_admin' where user_id = $1 returning role", [users.secondSuper])).rows[0].role;
    });
    expect(role).toBe("conference_admin");
  });

  it("the last super admin cannot be removed, also not from outside the website", async () => {
    await expectPgError(
      asRole(db, "service_role", null, (q) => q("update public.admin_users set role = 'conference_admin' where user_id = $1", [users.superAdmin])),
      /last active super_admin/,
    );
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
  let proj: { id: string; reference_code: string };

  beforeAll(async () => {
    proj = (await submit("submit_project", projectPayload({
      members: [
        { student_id: "REV-7788", full_name: "Lina Reviewcase", is_leader: true },
        { student_id: "REV-7789", full_name: "Omar Second", is_leader: false },
      ],
    }))) as any;
  });

  it("reviewers see nothing until a submission is assigned to them", async () => {
    const before = await adminCall(users.reviewer, "select public.admin_list_submissions('project') r");
    expect(before.rows.find((x: any) => x.id === proj.id)).toBeUndefined();
    expect(await adminCall(users.reviewer, "select public.admin_get_submission('project', $1) r", [proj.id])).toBeNull();
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_save_review('project', $1, 'accept', 8, 'x')", [proj.id])),
      "42501",
    );
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_assign_reviewer('project', array[$1]::uuid[], $2)", [proj.id, users.reviewer])),
      "42501",
    );
  });

  it("conference admin assigns; the reviewer then sees it with contact details masked and evaluates it", async () => {
    const options = await adminCall(users.editor, "select public.admin_reviewer_options() r");
    expect(options.some((o: any) => o.user_id === users.reviewer)).toBe(true);
    expect(options.some((o: any) => o.user_id === users.readOnly)).toBe(false);
    await expectPgError(
      asRole(db, "authenticated", users.editor, (q) => q("select public.admin_assign_reviewer('project', array[$1]::uuid[], $2)", [proj.id, users.readOnly])),
      /cannot review/,
    );
    const n = await adminCall(users.editor, "select public.admin_assign_reviewer('project', array[$1]::uuid[], $2) r", [proj.id, users.reviewer], true);
    expect(n).toBe(1);

    const list = await adminCall(users.reviewer, "select public.admin_list_submissions('project', null, null, null, null, 'newest', 25, 0, false, 'all') r");
    expect(list.scope).toBe("mine");
    expect(list.rows.map((x: any) => x.id)).toEqual([proj.id]);
    expect(list.masked).toBe(true);
    expect(list.rows[0].leader.student_id).toBe("RE••••••");
    expect(list.rows[0].whatsapp).not.toContain("1001234");

    const detail = await adminCall(users.reviewer, "select public.admin_get_submission('project', $1) r", [proj.id]);
    expect(detail.assigned_to_me).toBe(true);
    expect(detail.contact_masked).toBe(true);
    expect(detail.members[0].student_id).toBe("RE••••••");
    expect(detail.admin_notes).toBeNull();

    // Searching by a student ID must not reveal anything without the contact permission.
    const probe = await adminCall(users.reviewer, "select public.admin_list_submissions('project', 'rev-7788') r");
    expect(probe.total).toBe(0);

    await adminCall(users.reviewer, "select public.admin_save_review('project', $1, 'minor_revision', 7, 'Clarify the method') r", [proj.id], true);
    await adminCall(users.reviewer, "select public.admin_save_review('project', $1, 'accept', 8, 'Updated after second reading') r", [proj.id], true);
    const reviews = await db.query("select recommendation, score from public.submission_reviews where submission_id = $1", [proj.id]);
    expect(reviews.rows).toEqual([{ recommendation: "accept", score: 8 }]);
    await expectPgError(
      asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_set_status('project', array[$1]::uuid[], 'accepted')", [proj.id])),
      "42501",
    );
  });

  it("conference admin sees all reviews, decides, and messages the team", async () => {
    const detail = await adminCall(users.editor, "select public.admin_get_submission('project', $1) r", [proj.id]);
    expect(detail.contact_masked).toBe(false);
    expect(detail.members[0].student_id).toBe("REV-7788");
    expect(detail.reviews).toHaveLength(1);
    expect(detail.assignments[0].reviewer_id).toBe(users.reviewer);
    await adminCall(users.editor, "select public.admin_set_status('project', array[$1]::uuid[], 'accepted', 'Committee decision') r", [proj.id], true);
    await adminCall(users.editor, "select public.admin_set_team_message('project', $1, 'Congratulations! Prepare a 10-minute talk.') r", [proj.id], true);
    const stats = await adminCall(users.editor, "select public.admin_dashboard_stats() r");
    expect(stats.reviews.reviewed).toBeGreaterThanOrEqual(1);
    const reports = await adminCall(users.editor, "select public.admin_reports() r");
    expect(reports.recommendations.accept).toBeGreaterThanOrEqual(1);
    expect(reports.reviewers.some((r: any) => r.assigned >= 1)).toBe(true);
  });

  it("read-only admin can view and report but not modify or export", async () => {
    const list = await adminCall(users.readOnly, "select public.admin_list_submissions('project') r");
    expect(list.total).toBeGreaterThan(0);
    expect(await adminCall(users.readOnly, "select public.admin_reports() r")).toBeTruthy();
    for (const sql of [
      "select public.admin_set_status('project', array[$1]::uuid[], 'rejected')",
      "select public.admin_set_notes('project', $1, 'x')",
      "select public.admin_set_team_message('project', $1, 'x')",
      "select public.admin_delete_submission('project', $1)",
      "select public.admin_export_submissions('project')",
    ]) {
      await expectPgError(asRole(db, "authenticated", users.readOnly, (q) => q(sql, sql.includes("$1") ? [proj.id] : [])), "42501");
    }
  });

  it("exports require the export permission and are written to the audit log", async () => {
    await expectPgError(asRole(db, "authenticated", users.reviewer, (q) => q("select public.admin_export_submissions('project')")), "42501");
    const exp = await adminCall(users.editor, "select public.admin_export_submissions('project') r", [], true);
    expect(exp.rows[0].members.length).toBeGreaterThan(0);
    expect(exp.masked).toBe(false);
    const audit = await adminCall(users.superAdmin, "select public.admin_audit_list(50, 0, 'export') r");
    expect(audit.rows[0].actor_email).toBe("editor@test.local");
    const all = await adminCall(users.superAdmin, "select public.admin_audit_list(200) r");
    const actions = new Set(all.rows.map((x: any) => x.action));
    for (const a of ["assign_reviewer", "status_change", "export"]) expect(actions.has(a)).toBe(true);
  });

  it("only super admins delete submissions (assignments and reviews go too)", async () => {
    await expectPgError(asRole(db, "authenticated", users.editor, (q) => q("select public.admin_delete_submission('project', $1)", [proj.id])), "42501");
    expect(await adminCall(users.superAdmin, "select public.admin_delete_submission('project', $1) r", [proj.id], true)).toBe(true);
    const left = await db.query("select (select count(*) from submission_assignments where submission_id = $1)::int a, (select count(*) from submission_reviews where submission_id = $1)::int r", [proj.id]);
    expect(left.rows[0]).toEqual({ a: 0, r: 0 });
  });

  it("lists, filters and searches submissions with full team details for full-access roles", async () => {
    const leaderName = `Unique Leader ${randomUUID().slice(0, 6)}`;
    const sub = await submit("submit_abstract", abstractPayload({
      faculty_id: FACULTY.business,
      theme_ids: [THEME.business3],
      members: [
        { student_id: "BUS-001", full_name: leaderName, is_leader: true },
        { student_id: "BUS-002", full_name: "Member Two", is_leader: false },
      ],
    }));
    const proj = await submit("submit_project", projectPayload({ faculty_ids: [FACULTY.business, FACULTY.cs], theme_ids: [THEME.business3, THEME.cs2] }));
    const r = await asRole(db, "authenticated", users.superAdmin, async (q) => ({
      byFaculty: (await q("select public.admin_list_submissions('abstract', null, $1) r", [FACULTY.business])).rows[0].r,
      bySearch: (await q("select public.admin_list_submissions('abstract', $1, null, null, null, 'newest', 25, 0, true) r", [leaderName.toLowerCase()])).rows[0].r,
      byId: (await q("select public.admin_list_submissions('abstract', 'bus-001') r")).rows[0].r,
      unassigned: (await q("select public.admin_list_submissions('abstract', null, null, null, null, 'newest', 100, 0, false, 'unassigned') r")).rows[0].r,
      projects: (await q("select public.admin_list_submissions('project', null, $1) r", [FACULTY.business])).rows[0].r,
      byTheme: (await q("select public.admin_list_submissions('project', null, null, $1) r", [THEME.business3])).rows[0].r, // not its first theme
      detail: (await q("select public.admin_get_submission('project', $1) r", [proj.id])).rows[0].r,
    }));
    expect(r.byFaculty.rows.every((x: any) => x.faculties[0].id === FACULTY.business)).toBe(true);
    expect(r.bySearch.total).toBe(1);
    expect(r.bySearch.rows[0].leader).toEqual({ student_id: "BUS-001", full_name: leaderName });
    expect(r.bySearch.rows[0].members).toHaveLength(2);
    expect(r.byId.rows.some((x: any) => x.reference_code === sub.reference_code)).toBe(true);
    expect(r.unassigned.rows.some((x: any) => x.reference_code === sub.reference_code)).toBe(true);
    expect(r.projects.rows.some((x: any) => x.reference_code === proj.reference_code)).toBe(true);
    expect(r.byTheme.rows.some((x: any) => x.reference_code === proj.reference_code)).toBe(true);
    expect(r.detail.themes.map((x: any) => [x.id, x.faculty_id])).toEqual([[THEME.cs2, FACULTY.cs], [THEME.business3, FACULTY.business]]);
    expect(r.detail.faculties).toHaveLength(2);
    expect(r.detail.history[0].to_status).toBe("submitted");
  });
});

// ---------------------------------------------------------------------------
describe("access by faculty: the own faculty, and joint projects with allowed faculties", () => {
  const people = {
    eng: randomUUID(), // conference admin: assigned Engineering, allowed Computers & IT
    noPartner: randomUUID(), // assigned Engineering, allowed nothing else
    noAssigned: randomUUID(), // allowed Computers & IT, no assigned faculty
    engReviewer: randomUUID(),
    target: randomUUID(),
  };
  const save = (caller: string, over: Record<string, unknown> = {}) => {
    const a = { user: people.target, role: "conference_admin", active: true, assigned: null, allowed: [] as string[], ...over };
    return adminCall(
      caller,
      "select public.admin_save_user($1, $2, 'Some Name', $3, $4, $5, $6::uuid[]) r",
      [a.user, `${a.user}@test.local`, a.role, a.active, a.assigned, a.allowed],
      true,
    );
  };
  const ids = async (user: string, sql: string, params: unknown[] = []) => ((await adminCall(user, sql, params)).rows as any[]).map((r) => r.id);
  const all = (type: "abstract" | "project") => `select public.admin_list_submissions('${type}', null, null, null, null, 'newest', 5000) r`;
  const open = (user: string, type: "abstract" | "project", id: string) => adminCall(user, `select public.admin_get_submission('${type}', $1) r`, [id]);

  // The projects of the scenarios, by the faculties that take part.
  const { eng, cs, pt, pharmacy } = FACULTY;
  const combinations = {
    "eng": [eng],
    "cs": [cs],
    "pt": [pt],
    "eng+cs": [eng, cs],
    "eng+pt": [eng, pt],
    "eng+pharmacy": [eng, pharmacy],
    "cs+pt": [cs, pt],
    "eng+cs+pharmacy": [eng, cs, pharmacy],
  } as const;
  type Combination = keyof typeof combinations;
  const projects = {} as Record<Combination, { id: string; reference_code: string }>;
  const abstracts = {} as Record<"eng" | "cs", { id: string; reference_code: string }>;
  const firstTheme: Record<string, string> = { [eng]: THEME.eng1, [cs]: THEME.cs1, [pt]: THEME.pt1, [pharmacy]: THEME.pharmacy2 };
  /** Which of the scenario projects a person gets in the list. */
  const visible = async (user: string) => {
    const got = new Set(await ids(user, all("project")));
    return (Object.keys(projects) as Combination[]).filter((k) => got.has(projects[k].id));
  };

  beforeAll(async () => {
    for (const id of Object.values(people)) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test.local`]);
    expect(await save(users.superAdmin, { user: people.eng, assigned: eng, allowed: [cs] })).toBe(true);
    await save(users.superAdmin, { user: people.noPartner, assigned: eng, allowed: [eng] });
    await save(users.superAdmin, { user: people.noAssigned, allowed: [cs, eng] });
    await save(users.superAdmin, { user: people.engReviewer, role: "reviewer", assigned: eng, allowed: [cs] });
    for (const [key, faculties] of Object.entries(combinations)) {
      projects[key as Combination] = (await submit("submit_project", projectPayload({
        faculty_ids: faculties, theme_ids: faculties.map((f) => firstTheme[f]), title: `Scenario ${key}`,
      }))) as any;
    }
    abstracts.eng = (await submit("submit_abstract", abstractPayload({ faculty_id: eng, theme_ids: [THEME.eng1] }))) as any;
    abstracts.cs = (await submit("submit_abstract", abstractPayload())) as any;
  });

  // [allowed faculties, project, may see it]; the assigned faculty is always Engineering
  it.each<[string, string[], Combination, boolean]>([
    ["joint project of both faculties", [cs], "eng+cs", true],
    ["project of the assigned faculty only", [cs], "eng", true],
    ["project of the assigned faculty only, nothing allowed", [], "eng", true],
    ["joint project, nothing allowed", [], "eng+cs", false],
    ["own project, two allowed faculties", [cs, pt], "eng", true],
    ["both and a third faculty, two allowed", [cs, pt], "eng+cs+pharmacy", true],
    ["faculty that is not allowed, two allowed", [cs, pt], "eng+pharmacy", false],
    ["single project of the first allowed faculty, two allowed", [cs, pt], "cs", false],
    ["project of the allowed faculty only", [cs], "cs", false],
    ["joint project without the assigned faculty", [cs], "cs+pt", false],
    ["joint project with a faculty that is not allowed", [cs], "eng+pharmacy", false],
    ["joint project of both and a third faculty", [cs], "eng+cs+pharmacy", true],
    ["second allowed faculty", [cs, pharmacy], "eng+pharmacy", true],
    ["faculty outside the two allowed ones", [cs, pharmacy], "eng+pt", false],
    ["two allowed faculties without the assigned one", [cs, pt], "cs+pt", false],
    ["first of two allowed faculties", [cs, pt], "eng+cs", true],
    ["second of two allowed faculties", [cs, pt], "eng+pt", true],
    ["single project of an allowed faculty, two allowed", [cs, pt], "pt", false],
    ["assigned faculty ticked as allowed too, its own project", [eng, cs], "eng", true],
    ["only the assigned faculty ticked", [eng], "eng+cs", false],
  ])("%s", async (_name, allowed, key, expected) => {
    for (const role of ["conference_admin", "read_only"]) {
      await save(users.superAdmin, { role, assigned: eng, allowed });
      expect((await visible(people.target)).includes(key)).toBe(expected); // list
      expect(Boolean(await open(people.target, "project", projects[key].id))).toBe(expected); // direct address
      expect((await ids(people.target, "select public.admin_list_submissions('project', $1) r", [projects[key].reference_code])).length).toBe(expected ? 1 : 0); // search
    }
  });

  it("the same list for every role; other permissions stay as they are", async () => {
    expect(await visible(people.eng)).toEqual(["eng", "eng+cs", "eng+cs+pharmacy"]);
    expect(await visible(users.superAdmin)).toEqual(Object.keys(combinations));
    const list = await adminCall(people.eng, all("project"));
    expect(list.total).toBe(list.rows.length); // the total does not give away hidden ones
    const me = await adminCall(people.eng, "select public.admin_my_permissions() r");
    expect([me.assigned_faculty.id, me.allowed_faculties.map((f: any) => f.id)]).toEqual([eng, [cs]]);
    expect(me.permissions).toContain("submissions.decide");
  });

  it("abstracts of the assigned faculty, whatever is allowed; never of an allowed one; Super Admins see them all", async () => {
    for (const [user, own, other] of [
      [people.eng, "eng", "cs"], [people.noPartner, "eng", "cs"], [users.editor, "cs", "eng"], [users.readOnly, "cs", "eng"],
    ] as [string, "eng" | "cs", "eng" | "cs"][]) {
      const list = await adminCall(user, all("abstract"));
      expect(list.total).toBe(list.rows.length);
      expect(list.rows.every((r: any) => r.faculties.length === 1 && r.faculties[0].id === FACULTY[own])).toBe(true);
      expect(list.rows.map((r: any) => r.id)).toContain(abstracts[own].id);
      expect(await open(user, "abstract", abstracts[own].id)).toMatchObject({ id: abstracts[own].id });
      expect(await open(user, "abstract", abstracts[other].id)).toBeNull();
      expect(await ids(user, "select public.admin_list_submissions('abstract', $1) r", [abstracts[own].reference_code])).toEqual([abstracts[own].id]);
      expect(await ids(user, "select public.admin_list_submissions('abstract', $1) r", [abstracts[other].reference_code])).toEqual([]);
      expect(await ids(user, "select public.admin_list_submissions('abstract', null, $1) r", [FACULTY[other]])).toEqual([]);
    }
    expect(await adminCall(people.noAssigned, all("abstract"))).toMatchObject({ total: 0, rows: [] });
    for (const a of Object.values(abstracts)) expect(await open(people.noAssigned, "abstract", a.id)).toBeNull();
    const everything = await ids(users.superAdmin, all("abstract"));
    for (const a of Object.values(abstracts)) {
      expect(everything).toContain(a.id);
      expect(await open(users.superAdmin, "abstract", a.id)).toMatchObject({ id: a.id });
    }
  });

  it("without allowed faculties the own faculty stays visible; without an assigned one nothing is", async () => {
    expect(await visible(people.noPartner)).toEqual(["eng"]);
    const own = await adminCall(people.noPartner, "select public.admin_dashboard_stats() r");
    expect(own.by_faculty.map((f: any) => f.id)).toEqual([eng]);
    expect(own.totals.abstracts).toBeGreaterThan(0);
    for (const user of [people.noAssigned]) {
      expect(await adminCall(user, all("project"))).toMatchObject({ total: 0, rows: [] });
      for (const p of Object.values(projects)) expect(await open(user, "project", p.id)).toBeNull();
      const stats = await adminCall(user, "select public.admin_dashboard_stats() r");
      expect(stats).toMatchObject({ totals: { abstracts: 0, projects: 0, students: 0, pending_review: 0, faculties_total: 0 }, by_faculty: [], recent: [] });
    }
  });

  it("parameters do not open anything else: filter, theme, status, paging, scope", async () => {
    const hidden = (Object.keys(projects) as Combination[]).filter((k) => !["eng", "eng+cs", "eng+cs+pharmacy"].includes(k)).map((k) => projects[k].id);
    for (const [sql, params] of [
      ["select public.admin_list_submissions('project', null, $1, null, null, 'newest', 5000) r", [eng]],
      ["select public.admin_list_submissions('project', null, $1, null, null, 'newest', 5000) r", [pharmacy]],
      ["select public.admin_list_submissions('project', null, $1, null, null, 'newest', 5000) r", [pt]],
      ["select public.admin_list_submissions('project', null, null, $1, null, 'newest', 5000) r", [THEME.eng1]],
      ["select public.admin_list_submissions('project', null, null, null, 'submitted', 'oldest', 5000) r", []],
      ["select public.admin_list_submissions('project', 'scenario', null, null, null, 'group', 5000, 0, true, 'unassigned') r", []],
      ["select public.admin_list_submissions('project', 'scenario', null, null, null, 'newest', 5000, 1, true, 'all') r", []],
    ] as [string, unknown[]][]) {
      const got = await ids(people.eng, sql, params);
      expect(got.filter((id) => hidden.includes(id))).toEqual([]);
    }
    expect(await ids(people.eng, "select public.admin_list_submissions('project', null, $1) r", [pt])).toEqual([]);
    // page by page: exactly the visible ones
    const first = await adminCall(people.eng, "select public.admin_list_submissions('project', 'scenario', null, null, null, 'oldest', 1, 0) r");
    const second = await adminCall(people.eng, "select public.admin_list_submissions('project', 'scenario', null, null, null, 'oldest', 1, 1) r");
    const third = await adminCall(people.eng, "select public.admin_list_submissions('project', 'scenario', null, null, null, 'oldest', 1, 2) r");
    expect([first.total, second.total, third.total]).toEqual([3, 3, 3]);
    expect([first, second, third].map((p) => p.rows[0].id).sort()).toEqual([projects.eng.id, projects["eng+cs"].id, projects["eng+cs+pharmacy"].id].sort());
  });

  it("direct queries on the tables and helper functions are refused for every admin", async () => {
    for (const user of [people.eng, users.readOnly, users.reviewer, users.superAdmin, users.inactive, users.student]) {
      for (const table of ["project_submissions", "abstract_submissions", "project_faculties", "teams", "team_members", "project_themes",
        "abstract_themes", "submission_status_history", "submission_assignments", "submission_reviews"]) {
        await expectPgError(asRole(db, "authenticated", user, (q) => q(`select * from public.${table}`)), "42501");
      }
      for (const call of ["private.visible_submissions('project')", `private.visible_submissions('project', '${users.superAdmin}')`,
        "private.scope_faculties()", `private.submission_in_scope('project', '${projects.eng.id}')`]) {
        await expectPgError(asRole(db, "authenticated", user, (q) => q(`select ${call}`)), "42501");
      }
    }
    const { rows } = await db.query(
      `select c.relname, c.relrowsecurity as rls, (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relname in ('project_submissions', 'abstract_submissions', 'project_faculties', 'teams', 'team_members')`,
    );
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.rls && r.policies === 0)).toBe(true);
  });

  it("nothing else can be changed, also in a mixed selection", async () => {
    const ok = projects["eng+cs"].id, no = projects["cs"].id;
    for (const [sql, params] of [
      ["select public.admin_set_status('project', array[$1]::uuid[], 'accepted')", [no]],
      ["select public.admin_set_status('project', $1::uuid[], 'accepted')", [[ok, no]]],
      ["select public.admin_set_status('abstract', array[$1]::uuid[], 'accepted')", [abstracts.cs.id]],
      ["select public.admin_set_notes('project', $1, 'x')", [no]],
      ["select public.admin_set_team_message('project', $1, 'x')", [projects["cs+pt"].id]],
      ["select public.admin_assign_reviewer('project', array[$1]::uuid[], $2)", [no, people.engReviewer]],
      ["select public.admin_assign_reviewer('abstract', array[$1]::uuid[], $2)", [abstracts.cs.id, users.superAdmin]],
    ] as [string, unknown[]][]) {
      await expectPgError(asRole(db, "authenticated", people.eng, (q) => q(sql, params)), "42501");
    }
    const { rows } = await db.query("select distinct status, admin_notes, team_message from public.project_submissions where id = any ($1)", [Object.values(projects).map((p) => p.id)]);
    expect(rows).toEqual([{ status: "submitted", admin_notes: null, team_message: null }]);
    expect(await adminCall(people.eng, "select public.admin_set_status('project', array[$1]::uuid[], 'under_review') r", [ok])).toBe(1);
    expect(await adminCall(people.eng, "select public.admin_set_status('abstract', array[$1]::uuid[], 'under_review') r", [abstracts.eng.id])).toBe(1);
  });

  it("deleting needs the access as well as the permission", async () => {
    await db.query("insert into public.role_permissions (role_key, permission_key) values ('conference_admin', 'submissions.delete')");
    try {
      await expectPgError(asRole(db, "authenticated", people.eng, (q) => q("select public.admin_delete_submission('project', $1)", [projects.cs.id])), "42501");
      await expectPgError(asRole(db, "authenticated", people.eng, (q) => q("select public.admin_delete_submission('abstract', $1)", [abstracts.cs.id])), "42501");
      expect(await adminCall(people.eng, "select public.admin_delete_submission('project', $1) r", [projects["eng+cs"].id])).toBe(true); // rolled back
    } finally {
      await db.query("delete from public.role_permissions where role_key = 'conference_admin' and permission_key = 'submissions.delete'");
    }
  });

  it("without the contact permission: full contact data in joint projects only, hidden elsewhere", async () => {
    await save(users.superAdmin, { role: "read_only", assigned: eng, allowed: [cs] });
    const hidden = /•/;
    const row = async (type: "abstract" | "project", search: string) =>
      adminCall(people.target, "select public.admin_list_submissions($1, $2, null, null, null, 'newest', 25, 0, true) r", [type, search]);
    for (const [type, s, full] of [
      ["project", projects["eng+cs"], true], ["project", projects["eng+cs+pharmacy"], true], ["project", projects.eng, false], ["abstract", abstracts.eng, false],
    ] as ["abstract" | "project", { id: string; reference_code: string }, boolean][]) {
      const listed = await row(type, s.reference_code);
      const detail = await open(people.target, type, s.id);
      expect([listed.masked, detail.contact_masked]).toEqual([!full, !full]);
      for (const value of [listed.rows[0].whatsapp, listed.rows[0].leader.student_id, ...listed.rows[0].members.map((m: any) => m.student_id),
        detail.team.whatsapp, ...detail.members.map((m: any) => m.student_id)]) {
        expect(hidden.test(value)).toBe(!full);
      }
      // the search finds a student ID only where it is shown
      const { rows } = await db.query(
        `select m.student_id, t.whatsapp from public.team_members m join public.teams t on t.id = m.team_id
          where m.is_leader and t.id = (select team_id from public.${type}_submissions where id = $1)`, [s.id]);
      for (const term of [rows[0].student_id, rows[0].whatsapp]) {
        expect((await row(type, term)).rows.some((r: any) => r.id === s.id)).toBe(full);
      }
    }
    expect((await adminCall(people.target, all("project"))).masked).toBe(true); // the own project is in the list too
    expect(await open(people.target, "project", projects["cs+pt"].id)).toBeNull(); // nothing new is visible
  });

  it("exports, statistics and reports cover only the visible submissions", async () => {
    const exported = await adminCall(people.eng, "select public.admin_export_submissions('project') r");
    const seen = await adminCall(people.eng, all("project"));
    expect(exported.rows.map((r: any) => r.id).sort()).toEqual(seen.rows.map((r: any) => r.id).sort());
    for (const r of exported.rows) {
      const f = r.faculties.map((x: any) => x.id);
      expect(f.includes(eng) && (f.length === 1 || f.includes(cs))).toBe(true);
    }
    const abs = (await adminCall(people.eng, "select public.admin_export_submissions('abstract') r")).rows;
    expect(abs.map((r: any) => r.id)).toContain(abstracts.eng.id);
    expect(abs.every((r: any) => r.faculties[0].id === eng)).toBe(true);
    expect((await adminCall(people.eng, "select public.admin_export_submissions('abstract', null, $1) r", [cs])).rows).toEqual([]);
    expect((await adminCall(people.eng, "select public.admin_export_submissions('project', null, $1) r", [pt])).rows).toEqual([]);

    const n = exported.rows.length, a = abs.length;
    const withCs = exported.rows.filter((r: any) => r.faculties.some((x: any) => x.id === cs)).length;
    const stats = await adminCall(people.eng, "select public.admin_dashboard_stats() r");
    expect(stats.totals).toMatchObject({ abstracts: a, projects: n, teams: a + n, faculties_total: 2, faculties_participating: 2 });
    // per faculty only the visible projects are counted, not all projects of that faculty
    expect(stats.by_faculty.map((f: any) => [f.id, f.abstracts, f.projects])).toEqual([[cs, 0, withCs], [eng, a, n]]);
    for (const k of ["cs", "cs+pt", "eng+pharmacy"] as const) expect(JSON.stringify(stats)).not.toContain(projects[k].reference_code);
    const reports = await adminCall(people.eng, "select public.admin_reports() r");
    const count = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    expect(reports.faculty_status.map((f: any) => [f.faculty_id, count(f.abstracts), count(f.projects)])).toEqual([[cs, 0, withCs], [eng, a, n]]);
    expect(reports.themes.some((t: any) => t.theme_id === THEME.pt1 || t.theme_id === THEME.pharmacy2)).toBe(false);

    const everything = await adminCall(users.superAdmin, "select public.admin_dashboard_stats() r");
    expect(everything.by_faculty).toHaveLength(8);
    expect(everything.totals.projects).toBeGreaterThan(n);
    expect(everything.totals.abstracts).toBeGreaterThan(0);
    const { rows } = await db.query("select faculty_id, count(*)::int n from public.project_faculties group by 1");
    for (const r of rows) expect(everything.by_faculty.find((f: any) => f.id === r.faculty_id).projects).toBe(r.n);
  });

  it("reviewers need the assignment and the access, and lose a project with the faculty", async () => {
    const assign = (type: string, id: string) =>
      adminCall(users.superAdmin, "select public.admin_assign_reviewer($1, array[$2]::uuid[], $3) r", [type, id, people.engReviewer], true);
    await expectPgError(assign("project", projects.cs.id), /no access to this submission/);
    await expectPgError(assign("project", projects["cs+pt"].id), /no access to this submission/);
    await expectPgError(assign("abstract", abstracts.cs.id), /no access to this submission/);
    expect(await visible(people.engReviewer)).toEqual([]); // not assigned yet
    expect(await assign("project", projects["eng+cs"].id)).toBe(1);

    const option = async (user: string) =>
      (await adminCall(user, "select public.admin_reviewer_options() r")).find((o: any) => o.user_id === people.engReviewer);
    expect(await option(people.eng)).toMatchObject({ role: "reviewer", assigned_faculty_id: eng, faculty_ids: [cs] });
    expect(await option(people.noAssigned)).toBeUndefined();

    expect(await visible(people.engReviewer)).toEqual(["eng+cs"]);
    await adminCall(people.engReviewer, "select public.admin_save_review('project', $1, 'accept', 9, null) r", [projects["eng+cs"].id], true);
    expect(await adminCall(people.engReviewer, "select public.admin_my_overview() r")).toMatchObject({ assigned: 1, reviewed: 1, projects: 1, abstracts: 0 });

    await save(users.superAdmin, { user: people.engReviewer, role: "reviewer", assigned: eng, allowed: [pt] });
    expect(await visible(people.engReviewer)).toEqual([]); // not even own projects without an assignment
    expect(await open(people.engReviewer, "project", projects["eng+cs"].id)).toBeNull();
    expect(await adminCall(people.engReviewer, "select public.admin_my_overview() r")).toMatchObject({ assigned: 0, reviewed: 0 });
    // An abstract of the own faculty can be assigned and stays, whatever is allowed.
    expect(await assign("abstract", abstracts.eng.id)).toBe(1);
    expect(await ids(people.engReviewer, all("abstract"))).toEqual([abstracts.eng.id]);
    await expectPgError(
      asRole(db, "authenticated", people.engReviewer, (q) => q("select public.admin_save_review('project', $1, 'reject', 1, null)", [projects["eng+cs"].id])),
      "42501",
    );
  });

  it("changes of the faculties apply at once; a deactivated account sees nothing", async () => {
    await save(users.superAdmin, { role: "read_only", assigned: eng, allowed: [cs, pharmacy] });
    expect(await visible(people.target)).toEqual(["eng", "eng+cs", "eng+pharmacy", "eng+cs+pharmacy"]);
    await save(users.superAdmin, { role: "read_only", assigned: eng, allowed: [pharmacy] }); // one removed
    expect(await visible(people.target)).toEqual(["eng", "eng+pharmacy", "eng+cs+pharmacy"]);
    await save(users.superAdmin, { role: "read_only", assigned: pt, allowed: [cs] }); // another assigned faculty
    expect(await visible(people.target)).toEqual(["pt", "cs+pt"]);
    await save(users.superAdmin, { role: "read_only", active: false, assigned: pt, allowed: [cs] });
    await expectPgError(asRole(db, "authenticated", people.target, (q) => q(all("project"))), "42501");
    await expectPgError(open(people.target, "project", projects["cs+pt"].id), "42501");
    await expectPgError(asRole(db, "authenticated", people.target, (q) => q("select public.admin_export_submissions('project')")), "42501");
    const { rows } = await db.query("select count(*)::int n from private.visible_submissions('project', $1)", [people.target]);
    expect(rows[0].n).toBe(0);
  });

  it("only a super admin changes access, and nobody their own", async () => {
    // Directly in the tables ...
    for (const user of [people.eng, people.noPartner, users.reviewer, users.superAdmin]) {
      await expectPgError(
        asRole(db, "authenticated", user, (q) => q("insert into public.admin_user_faculties (user_id, faculty_id) values ($1, $2)", [user, FACULTY.pt])),
        "42501",
      );
      await expectPgError(asRole(db, "authenticated", user, (q) => q("delete from public.admin_user_faculties")), "42501");
    }
    for (const change of ["role = 'super_admin'", `assigned_faculty_id = '${FACULTY.cs}'`, "is_active = true"]) {
      const n = await asRole(db, "authenticated", people.eng, async (q) =>
        (await q(`update public.admin_users set ${change} where user_id = $1 returning user_id`, [people.eng])).rowCount);
      expect(n).toBe(0);
    }
    // ... and through the function.
    await expectPgError(save(people.eng, { user: people.eng, allowed: [FACULTY.cs, FACULTY.eng] }), "42501");
    await expectPgError(save(users.editor, { role: "super_admin" }), "42501");
    await expectPgError(save(users.student, { user: users.student, role: "super_admin" }), "42501");
    await expectPgError(save(users.superAdmin, { user: users.superAdmin, role: "super_admin", allowed: [FACULTY.cs] }), /own access/);
    await expectPgError(save(users.superAdmin, { user: users.superAdmin, role: "reviewer" }), /own access/);
    // An admin reads their own rows, a super admin everybody's.
    const visible = (user: string) =>
      asRole(db, "authenticated", user, async (q) => (await q("select distinct user_id from public.admin_user_faculties")).rows.map((r) => r.user_id));
    expect(await visible(people.eng)).toEqual([people.eng]);
    expect(await visible(users.student)).toEqual([]);
    expect((await visible(users.superAdmin)).length).toBeGreaterThan(3);
  });

  it("admin_save_user saves all or nothing, and the audit log shows who may see what", async () => {
    await db.query("delete from public.admin_users where user_id = $1", [people.target]); // starts as a new admin
    expect(await save(users.superAdmin, { allowed: [FACULTY.pt, FACULTY.pt, FACULTY.nursing], assigned: FACULTY.pt })).toBe(true);
    const stored = async () =>
      (await db.query(
        `select a.role, a.is_active, a.assigned_faculty_id,
                array(select x.faculty_id::text from public.admin_user_faculties x where x.user_id = a.user_id order by 1) as allowed
           from public.admin_users a where a.user_id = $1`,
        [people.target],
      )).rows[0];
    const first = { role: "conference_admin", is_active: true, assigned_faculty_id: FACULTY.pt, allowed: [FACULTY.pt, FACULTY.nursing] };
    expect(await stored()).toEqual(first);

    await expectPgError(save(users.superAdmin, { role: "reviewer", allowed: [FACULTY.cs, randomUUID()] }), /unknown faculty/);
    await expectPgError(save(users.superAdmin, { role: "reviewer", assigned: randomUUID() }), /unknown faculty/);
    await expectPgError(save(users.superAdmin, { role: "no_such_role" }), /unknown role/);
    expect(await stored()).toEqual(first);

    expect(await save(users.superAdmin, { role: "reviewer", active: false, allowed: [FACULTY.cs] })).toBe(false);
    expect(await stored()).toEqual({ role: "reviewer", is_active: false, assigned_faculty_id: null, allowed: [FACULTY.cs] });
    const audit = await adminCall(users.superAdmin, "select public.admin_audit_list(1, 0, 'admin_user_faculties') r");
    expect(audit.rows[0]).toMatchObject({
      target: `${people.target}@test.local`,
      details: { allowed: ["computers-it"], previous: ["physical-therapy", "nursing"] },
    });
    // Deactivated: no access, whatever the faculties say.
    await expectPgError(asRole(db, "authenticated", people.target, (q) => q("select public.admin_list_submissions('abstract')")), "42501");
  });

  it("deleting a faculty clears it from the admins, also from the one who deletes it", async () => {
    await db.query("begin");
    const { rows } = await db.query("insert into public.faculties (slug, name_en, name_ar) values ('short-lived', 'Short lived', 'كلية مؤقتة') returning id");
    await db.query("update public.admin_users set assigned_faculty_id = $1 where user_id = any ($2)", [rows[0].id, [users.superAdmin, people.eng]]);
    await db.query("insert into public.admin_user_faculties (user_id, faculty_id) values ($1, $2)", [people.eng, rows[0].id]);
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: users.superAdmin, role: "authenticated" })]);
    await db.query("set local role authenticated");
    const deleted = await db.query("delete from public.faculties where slug = 'short-lived' returning id");
    const left = await db.query("select count(*)::int n from public.admin_users where assigned_faculty_id is not null and user_id = $1", [users.superAdmin]);
    await db.query("rollback");
    expect([deleted.rowCount, left.rows[0].n]).toEqual([1, 0]);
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
    expect(ok).toMatchObject({ ok: true, status: "submitted", type: "abstract", member_count: 1, themes: [{ id: THEME.cs1, faculty_id: FACULTY.cs }] });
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
