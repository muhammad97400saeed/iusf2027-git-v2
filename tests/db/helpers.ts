import { Client } from "pg";
import { randomUUID } from "node:crypto";

export const DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/iusf_test";

export type Role = "anon" | "authenticated" | "service_role";

export async function connect(): Promise<Client> {
  const client = new Client({ connectionString: DB_URL });
  await client.connect();
  return client;
}

/**
 * Runs `fn` inside a transaction as the given Postgres role with the given JWT
 * subject, exactly like PostgREST does for Supabase requests. Deferred
 * constraints are checked before the transaction is rolled back, so
 * commit-time integrity triggers are exercised too.
 */
export async function asRole<T>(
  client: Client,
  role: Role,
  userId: string | null,
  fn: (q: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>) => Promise<T>,
  opts: { commit?: boolean } = {},
): Promise<T> {
  await client.query("begin");
  try {
    const claims = userId
      ? { sub: userId, role: "authenticated", aud: "authenticated" }
      : { role };
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query(`set local role ${role}`);
    const result = await fn((sql, params) => client.query(sql, params as any[]));
    await client.query("set constraints all immediate");
    await client.query(opts.commit ? "commit" : "rollback");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}

export async function expectPgError(promise: Promise<unknown>, code: string | RegExp): Promise<void> {
  try {
    await promise;
  } catch (err: any) {
    const ok = typeof code === "string" ? err.code === code : code.test(String(err.message));
    if (!ok) throw new Error(`Expected error ${code}, got ${err.code}: ${err.message}`);
    return;
  }
  throw new Error(`Expected error ${code}, but the statement succeeded`);
}

export const FACULTY = {
  cs: "f0000000-0000-4000-8000-000000000001",
  eng: "f0000000-0000-4000-8000-000000000002",
  pt: "f0000000-0000-4000-8000-000000000003",
  dentistry: "f0000000-0000-4000-8000-000000000004",
  pharmacy: "f0000000-0000-4000-8000-000000000005",
  nursing: "f0000000-0000-4000-8000-000000000006",
  business: "f0000000-0000-4000-8000-000000000007",
  arts: "f0000000-0000-4000-8000-000000000008",
};
export const THEME = {
  cs1: "a1000000-0000-4000-8000-000000000001",
  cs2: "a1000000-0000-4000-8000-000000000002",
  eng1: "a2000000-0000-4000-8000-000000000001",
  eng2: "a2000000-0000-4000-8000-000000000002",
  pt1: "a3000000-0000-4000-8000-000000000001",
  pharmacy2: "a5000000-0000-4000-8000-000000000002",
  nursing4: "a6000000-0000-4000-8000-000000000004",
  business3: "a7000000-0000-4000-8000-000000000003",
  arts6: "a8000000-0000-4000-8000-000000000006",
  /** Conference-wide: shown on the homepage, not selectable. */
  conf1: "c0000000-0000-4000-8000-000000000001",
};

export const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

export function abstractPayload(overrides: Record<string, unknown> = {}) {
  return {
    idempotency_key: randomUUID(),
    locale: "en",
    group_name: `Team ${randomUUID().slice(0, 8)}`,
    faculty_id: FACULTY.cs,
    theme_ids: [THEME.cs1],
    abstract: words(120),
    supervisor_name: "Dr. Supervisor",
    whatsapp: "+20 100 123 4567",
    members: [
      { student_id: `S${randomUUID().slice(0, 6)}`, full_name: "Leader Student", is_leader: true },
      { student_id: `S${randomUUID().slice(0, 6)}`, full_name: "Second Student", is_leader: false },
    ],
    ...overrides,
  };
}

export function projectPayload(overrides: Record<string, unknown> = {}) {
  return {
    idempotency_key: randomUUID(),
    locale: "ar",
    group_name: `Project ${randomUUID().slice(0, 8)}`,
    faculty_ids: [FACULTY.cs, FACULTY.eng],
    theme_ids: [THEME.eng1],
    title: "Smart campus energy monitor",
    description: words(80),
    video_url: "https://youtu.be/dQw4w9WgXcQ",
    github_url: "https://github.com/iusf/energy-monitor.git/",
    supervisor_name: "Prof. Mentor",
    whatsapp: "01001234567",
    members: [
      { student_id: `P${randomUUID().slice(0, 6)}`, full_name: "Project Lead", is_leader: true },
    ],
    ...overrides,
  };
}
