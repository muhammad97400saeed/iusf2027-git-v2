#!/usr/bin/env node
/**
 * Local test harness: a small Supabase-compatible HTTP API (subset of
 * PostgREST, GoTrue and Storage) in front of a real PostgreSQL database that
 * has the project's migrations applied.
 *
 * Purpose: run the real Next.js app + real supabase-js against real Postgres
 * Row Level Security in environments where the Supabase CLI (Docker) or the
 * PostgREST/GoTrue binaries are unavailable. Every request is executed exactly
 * like PostgREST does: inside a transaction, as the role from the JWT
 * (anon / authenticated / service_role) with request.jwt.claims set.
 *
 * NOT for production — the deployed site talks to a real Supabase project.
 *
 *   node tests/e2e/supabase-shim.mjs   (SHIM_PORT=54321, TEST_DATABASE_URL, JWT_SECRET)
 */
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const PORT = Number(process.env.SHIM_PORT ?? 54321);
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/iusf_test";
export const JWT_SECRET = process.env.JWT_SECRET ?? "iusf-local-test-secret-with-at-least-32-chars";
const STORAGE_DIR = process.env.STORAGE_DIR ?? "/tmp/iusf-storage";

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 10 });
pool.on("error", (err) => console.error("[shim] idle client error (ignored):", err.message));
const refreshTokens = new Map(); // token -> { user, session }
const sessions = new Map(); // session id -> user id (GoTrue checks the session on /user)
const otpCodes = new Map(); // email -> 6-digit code (read by tests via /__test/otp)

// ---------------------------------------------------------------- JWT (HS256)
const b64url = (buf) => Buffer.from(buf).toString("base64url");
export function signJwt(payload, secret = JWT_SECRET) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}
function verifyJwt(token) {
  const [h, b, s] = String(token ?? "").split(".");
  if (!h || !b || !s) return null;
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(`${h}.${b}`).digest("base64url");
  if (s.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) return null;
  const payload = JSON.parse(Buffer.from(b, "base64url").toString());
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

// ---------------------------------------------------------------- helpers
function send(res, status, body, headers = {}) {
  const isBuffer = Buffer.isBuffer(body);
  const payload = body === undefined || body === null ? "" : isBuffer ? body : typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": isBuffer ? headers["Content-Type"] ?? "application/octet-stream" : "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD",
    "Access-Control-Expose-Headers": "Content-Range",
    ...headers,
  });
  res.end(payload);
}
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}
const ident = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw Object.assign(new Error(`invalid identifier ${name}`), { status: 400, code: "PGRST100" });
  return `"${name}"`;
};

function claimsFrom(req) {
  const auth = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  const token = auth || req.headers.apikey;
  const claims = verifyJwt(token);
  if (!claims) return null;
  return claims;
}

async function withRole(claims, fn) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const role = ["anon", "authenticated", "service_role"].includes(claims.role) ? claims.role : "anon";
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query(`set local role ${role}`);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function pgError(res, err, claims) {
  const code = err.code ?? "";
  let status = 500;
  if (err.status) status = err.status;
  else if (code === "42501") status = claims?.role === "anon" ? 401 : 403;
  else if (code === "23505" || code === "23503") status = 409;
  else if (/^(22|23|P0)/.test(code)) status = 400;
  else if (code === "42P01" || code === "42883") status = 404;
  send(res, status, { code, message: err.message, details: err.detail ?? null, hint: err.hint ?? null });
}

// ---------------------------------------------------------------- PostgREST subset
function buildFilters(params, values) {
  const where = [];
  for (const [key, raw] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(key)) continue;
    const col = ident(key);
    let negate = false;
    let expr = raw;
    if (expr.startsWith("not.")) {
      negate = true;
      expr = expr.slice(4);
    }
    const dot = expr.indexOf(".");
    const op = expr.slice(0, dot);
    const val = expr.slice(dot + 1);
    let sql;
    switch (op) {
      case "eq": values.push(val); sql = `${col} = $${values.length}`; break;
      case "neq": values.push(val); sql = `${col} <> $${values.length}`; break;
      case "gt": values.push(val); sql = `${col} > $${values.length}`; break;
      case "gte": values.push(val); sql = `${col} >= $${values.length}`; break;
      case "lt": values.push(val); sql = `${col} < $${values.length}`; break;
      case "lte": values.push(val); sql = `${col} <= $${values.length}`; break;
      case "like": values.push(val.replace(/\*/g, "%")); sql = `${col}::text like $${values.length}`; break;
      case "ilike": values.push(val.replace(/\*/g, "%")); sql = `${col}::text ilike $${values.length}`; break;
      case "is":
        if (!["null", "true", "false"].includes(val)) throw Object.assign(new Error("bad is"), { status: 400 });
        sql = `${col} is ${val}`;
        break;
      case "in": {
        const items = val.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, ""));
        values.push(items);
        sql = `${col}::text = any($${values.length}::text[])`;
        break;
      }
      default:
        throw Object.assign(new Error(`unsupported operator ${op}`), { status: 400, code: "PGRST100" });
    }
    where.push(negate ? `not (${sql})` : sql);
  }
  return where.length ? ` where ${where.join(" and ")}` : "";
}

function buildOrder(order) {
  if (!order) return "";
  const parts = order.split(",").map((p) => {
    const [col, ...mods] = p.split(".");
    let s = ident(col);
    if (mods.includes("desc")) s += " desc";
    if (mods.includes("nullsfirst")) s += " nulls first";
    if (mods.includes("nullslast")) s += " nulls last";
    return s;
  });
  return ` order by ${parts.join(", ")}`;
}

function buildSelect(select) {
  if (!select || select === "*") return "*";
  if (/[()!:]/.test(select)) throw Object.assign(new Error("embedding is not supported by the test shim"), { status: 400 });
  return select.split(",").map((c) => ident(c.trim())).join(", ");
}

async function handleRest(req, res, url, claims) {
  const table = url.pathname.replace(/^\/rest\/v1\//, "");
  const params = [...url.searchParams.entries()];
  const prefer = req.headers.prefer ?? "";
  const accept = req.headers.accept ?? "";
  const single = accept.includes("vnd.pgrst.object");

  if (table.startsWith("rpc/")) {
    const fn = table.slice(4);
    ident(fn);
    const body = req.method === "GET" ? Object.fromEntries(url.searchParams) : JSON.parse((await readBody(req)).toString() || "{}");
    return withRole(claims, async (c) => {
      const meta = await c.query(
        `select p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes) t) as types
           from pg_proc p where p.proname = $1 and p.pronamespace = 'public'::regnamespace`,
        [fn],
      );
      if (!meta.rows.length) throw Object.assign(new Error(`function ${fn} not found`), { code: "42883" });
      const { names = [], types = [] } = meta.rows[0];
      const values = [];
      const args = Object.entries(body).map(([k, v]) => {
        const i = names.indexOf(k);
        if (i === -1) throw Object.assign(new Error(`unknown argument ${k}`), { code: "42883" });
        const type = types[i];
        values.push(type === "jsonb" || type === "json" ? JSON.stringify(v) : v);
        return `${ident(k)} := $${values.length}::${type}`;
      });
      const r = await c.query(`select public.${ident(fn)}(${args.join(", ")}) as result`, values);
      send(res, 200, r.rows[0].result);
    });
  }

  ident(table);
  const values = [];
  const where = buildFilters(params, values);

  return withRole(claims, async (c) => {
    if (req.method === "GET" || req.method === "HEAD") {
      const limit = url.searchParams.get("limit");
      const offset = url.searchParams.get("offset");
      let sql = `select ${buildSelect(url.searchParams.get("select"))} from public.${ident(table)}${where}${buildOrder(url.searchParams.get("order"))}`;
      if (limit) sql += ` limit ${Number(limit)}`;
      if (offset) sql += ` offset ${Number(offset)}`;
      const r = await c.query(`select coalesce(json_agg(t), '[]'::json) as rows from (${sql}) t`, values);
      const rows = r.rows[0].rows;
      const headers = {};
      if (/count=exact/.test(prefer)) {
        const cnt = await c.query(`select count(*)::int n from public.${ident(table)}${where}`, values);
        const from = Number(offset ?? 0);
        headers["Content-Range"] = `${rows.length ? `${from}-${from + rows.length - 1}` : "*"}/${cnt.rows[0].n}`;
      }
      if (single) {
        if (rows.length !== 1) return send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `Results contain ${rows.length} rows`, hint: null });
        return send(res, 200, rows[0], headers);
      }
      return send(res, 200, req.method === "HEAD" ? "" : rows, headers);
    }

    const returning = /return=representation/.test(prefer);
    if (req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString() || "[]");
      const rowsIn = Array.isArray(body) ? body : [body];
      const cols = [...new Set(rowsIn.flatMap((r) => Object.keys(r)))];
      cols.forEach(ident);
      const colList = cols.map(ident).join(", ");
      values.push(JSON.stringify(rowsIn));
      let sql = `insert into public.${ident(table)} (${colList}) select ${colList} from json_populate_recordset(null::public.${ident(table)}, $${values.length}::json)`;
      if (/resolution=merge-duplicates/.test(prefer)) {
        const conflict = (url.searchParams.get("on_conflict") ?? "id").split(",").map(ident).join(", ");
        sql += ` on conflict (${conflict}) do update set ${cols.map((col) => `${ident(col)} = excluded.${ident(col)}`).join(", ")}`;
      } else if (/resolution=ignore-duplicates/.test(prefer)) {
        sql += " on conflict do nothing";
      }
      sql += " returning *";
      const r = await c.query(`with ins as (${sql}) select coalesce(json_agg(ins), '[]'::json) as rows from ins`, values);
      const rows = r.rows[0].rows;
      if (!returning) return send(res, 201, "");
      return send(res, 201, single ? rows[0] ?? null : rows);
    }

    if (req.method === "PATCH") {
      const body = JSON.parse((await readBody(req)).toString() || "{}");
      const cols = Object.keys(body);
      cols.forEach(ident);
      values.push(JSON.stringify(body));
      const p = values.length;
      const sets = cols.map((col) => `${ident(col)} = r.${ident(col)}`).join(", ");
      const sql = `update public.${ident(table)} as t set ${sets} from json_populate_record(null::public.${ident(table)}, $${p}::json) r${where.replace(/"(\w+)"/g, 't."$1"')} returning t.*`;
      const r = await c.query(`with upd as (${sql}) select coalesce(json_agg(upd), '[]'::json) as rows from upd`, values);
      const rows = r.rows[0].rows;
      if (!returning) return send(res, 204, "");
      if (single) {
        if (rows.length !== 1) return send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null });
        return send(res, 200, rows[0]);
      }
      return send(res, 200, rows);
    }

    if (req.method === "DELETE") {
      const r = await c.query(`with del as (delete from public.${ident(table)}${where} returning *) select coalesce(json_agg(del), '[]'::json) as rows from del`, values);
      if (!returning) return send(res, 204, "");
      return send(res, 200, r.rows[0].rows);
    }
    send(res, 405, { message: "method not allowed" });
  });
}

// ---------------------------------------------------------------- GoTrue subset
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt$${salt}$${crypto.scryptSync(password, salt, 32).toString("hex")}`;
}
function checkPassword(password, stored) {
  const [, salt, hash] = String(stored ?? "").split("$");
  if (!salt || !hash) return false;
  const computed = crypto.scryptSync(password, salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(hash));
}
function userJson(u) {
  return {
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: u.email,
    email_confirmed_at: u.email_confirmed_at ?? u.created_at,
    phone: "",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: u.raw_user_meta_data ?? {},
    identities: [],
    created_at: u.created_at,
    updated_at: u.updated_at,
    last_sign_in_at: u.last_sign_in_at,
  };
}
function session(u, sessionId = crypto.randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  sessions.set(sessionId, u.id);
  const access = signJwt({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, session_id: sessionId });
  const refresh = crypto.randomBytes(24).toString("hex");
  refreshTokens.set(refresh, { user: u.id, session: sessionId });
  return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: userJson(u) };
}
function revokeSessions(userId, keep = null) {
  for (const [sid, uid] of sessions) if (uid === userId && sid !== keep) sessions.delete(sid);
  for (const [tok, v] of refreshTokens) if (v.user === userId && v.session !== keep) refreshTokens.delete(tok);
}

async function handleAuth(req, res, url, claims) {
  const route = url.pathname.replace(/^\/auth\/v1/, "");
  const body = ["POST", "PUT"].includes(req.method) ? JSON.parse((await readBody(req)).toString() || "{}") : {};
  const q = (sql, params) => pool.query(sql, params);

  if (route === "/token" && req.method === "POST") {
    const grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      const { rows } = await q("select * from auth.users where lower(email) = lower($1)", [body.email ?? ""]);
      const u = rows[0];
      if (!u || !checkPassword(body.password ?? "", u.encrypted_password)) {
        return send(res, 400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials", error: "invalid_grant", error_description: "Invalid login credentials" });
      }
      await q("update auth.users set last_sign_in_at = now() where id = $1", [u.id]);
      return send(res, 200, session(u));
    }
    if (grant === "refresh_token") {
      const entry = refreshTokens.get(body.refresh_token);
      if (!entry || !sessions.has(entry.session)) return send(res, 400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
      refreshTokens.delete(body.refresh_token);
      const { rows } = await q("select * from auth.users where id = $1", [entry.user]);
      return send(res, 200, session(rows[0], entry.session));
    }
    return send(res, 400, { msg: "unsupported grant type" });
  }

  if (route === "/user") {
    if (!claims?.sub) return send(res, 403, { code: "bad_jwt", error_code: "bad_jwt", msg: "invalid JWT" });
    if (claims.session_id && !sessions.has(claims.session_id)) {
      return send(res, 403, { code: "session_not_found", error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" });
    }
    if (req.method === "PUT" && body.password) {
      await q("update auth.users set encrypted_password = $2, updated_at = now() where id = $1", [claims.sub, hashPassword(body.password)]);
    }
    const { rows } = await q("select * from auth.users where id = $1", [claims.sub]);
    if (!rows[0]) return send(res, 403, { code: "user_not_found", error_code: "user_not_found", msg: "User not found" });
    return send(res, 200, userJson(rows[0]));
  }

  if (route === "/logout") {
    const scope = url.searchParams.get("scope") ?? "global";
    if (claims?.sub) {
      if (scope === "global") revokeSessions(claims.sub);
      else if (scope === "others") revokeSessions(claims.sub, claims.session_id);
      else sessions.delete(claims.session_id);
    }
    return send(res, 204, "");
  }
  if (route === "/recover") return send(res, 200, {});

  // E-mail one-time codes (student accounts). The code is kept for tests.
  if (route === "/otp" && req.method === "POST") {
    const email = String(body.email ?? "").toLowerCase();
    const exists = await q("select 1 from auth.users where lower(email) = $1", [email]);
    if (!exists.rowCount) {
      if (body.create_user === false) return send(res, 422, { code: "otp_disabled", error_code: "otp_disabled", msg: "Signups not allowed for otp" });
      await q("insert into auth.users (email, encrypted_password, email_confirmed_at) values ($1, null, now())", [email]);
    }
    otpCodes.set(email, String(crypto.randomInt(0, 1_000_000)).padStart(6, "0"));
    return send(res, 200, {});
  }
  if (route === "/verify" && req.method === "POST") {
    const email = String(body.email ?? "").toLowerCase();
    if (!body.token || otpCodes.get(email) !== String(body.token)) {
      return send(res, 403, { code: "otp_expired", error_code: "otp_expired", msg: "Token has expired or is invalid" });
    }
    otpCodes.delete(email);
    const { rows } = await q("select * from auth.users where lower(email) = $1", [email]);
    return send(res, 200, session(rows[0]));
  }
  if (route === "/invite" && req.method === "POST") {
    if (claims?.role !== "service_role") return send(res, 403, { code: "not_admin", msg: "User not allowed" });
    const exists = await q("select 1 from auth.users where lower(email) = lower($1)", [body.email]);
    if (exists.rowCount) return send(res, 422, { code: "email_exists", error_code: "email_exists", msg: "A user with this email address has already been registered" });
    const { rows } = await q("insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, null, $2) returning *", [body.email, body.data ?? {}]);
    return send(res, 200, userJson(rows[0]));
  }

  if (route.startsWith("/admin/users")) {
    if (claims?.role !== "service_role") return send(res, 403, { code: "not_admin", msg: "User not allowed" });
    if (req.method === "POST") {
      const exists = await q("select 1 from auth.users where lower(email) = lower($1)", [body.email]);
      if (exists.rowCount) return send(res, 422, { code: "email_exists", error_code: "email_exists", msg: "A user with this email address has already been registered" });
      const { rows } = await q(
        "insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3) returning *",
        [body.email, hashPassword(body.password ?? crypto.randomUUID()), body.user_metadata ?? {}],
      );
      return send(res, 200, userJson(rows[0]));
    }
    if (req.method === "GET") {
      const { rows } = await q("select * from auth.users order by created_at");
      return send(res, 200, { users: rows.map(userJson), aud: "authenticated" });
    }
    const id = route.split("/")[3];
    if (req.method === "PUT" && id) {
      if (body.password) await q("update auth.users set encrypted_password = $2, updated_at = now() where id = $1", [id, hashPassword(body.password)]);
      const { rows } = await q("select * from auth.users where id = $1", [id]);
      return rows[0] ? send(res, 200, userJson(rows[0])) : send(res, 404, { code: "user_not_found", error_code: "user_not_found", msg: "User not found" });
    }
    if (req.method === "DELETE" && id) {
      await q("delete from auth.users where id = $1", [id]);
      return send(res, 200, {});
    }
  }
  send(res, 404, { msg: `auth route ${route} not implemented in test shim` });
}

// ---------------------------------------------------------------- Storage subset
async function handleStorage(req, res, url, claims) {
  const route = decodeURIComponent(url.pathname.replace(/^\/storage\/v1/, ""));
  if (route.startsWith("/object/public/") && req.method === "GET") {
    const [, , , bucket, ...rest] = route.split("/");
    const name = rest.join("/");
    const b = await pool.query("select public from storage.buckets where id = $1", [bucket]);
    if (!b.rows[0]?.public) return send(res, 404, { message: "not found" });
    const file = path.join(STORAGE_DIR, bucket, name);
    if (!file.startsWith(STORAGE_DIR) || !fs.existsSync(file)) return send(res, 404, { message: "not found" });
    const meta = await pool.query("select metadata from storage.objects where bucket_id = $1 and name = $2", [bucket, name]);
    return send(res, 200, fs.readFileSync(file), { "Content-Type": meta.rows[0]?.metadata?.mimetype ?? "application/octet-stream" });
  }
  if (route.startsWith("/object/")) {
    const [, , bucket, ...rest] = route.split("/");
    const name = rest.join("/");
    if (req.method === "POST" || req.method === "PUT") {
      const data = await readBody(req);
      const mimetype = req.headers["content-type"] ?? "application/octet-stream";
      const bucketRow = await pool.query("select * from storage.buckets where id = $1", [bucket]);
      const b = bucketRow.rows[0];
      if (!b) return send(res, 404, { statusCode: "404", error: "Bucket not found", message: "Bucket not found" });
      if (b.file_size_limit && data.length > Number(b.file_size_limit)) return send(res, 413, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" });
      if (b.allowed_mime_types?.length && !b.allowed_mime_types.includes(mimetype.split(";")[0])) return send(res, 415, { statusCode: "415", error: "invalid_mime_type", message: `mime type ${mimetype} is not supported` });
      const upsert = req.headers["x-upsert"] === "true";
      await withRole(claims, (c) =>
        c.query(
          `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)
           ${upsert ? "on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now()" : ""}`,
          [bucket, name, claims.sub ?? null, { mimetype, size: data.length }],
        ),
      );
      const file = path.join(STORAGE_DIR, bucket, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
      return send(res, 200, { Key: `${bucket}/${name}`, Id: crypto.randomUUID() });
    }
    if (req.method === "DELETE") {
      const body = JSON.parse((await readBody(req)).toString() || "{}");
      const names = body.prefixes ?? [name];
      const deleted = await withRole(claims, (c) =>
        c.query("delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name", [bucket, names]),
      );
      for (const row of deleted.rows) fs.rmSync(path.join(STORAGE_DIR, bucket, row.name), { force: true });
      return send(res, 200, deleted.rows);
    }
  }
  send(res, 404, { message: `storage route ${route} not implemented in test shim` });
}

// ---------------------------------------------------------------- server
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "OPTIONS") return send(res, 204, "");
  let claims = null;
  try {
    claims = claimsFrom(req);
    if (url.pathname.startsWith("/rest/v1/")) {
      if (!claims) return send(res, 401, { code: "PGRST301", message: "JWT invalid" });
      return await handleRest(req, res, url, claims);
    }
    if (url.pathname.startsWith("/auth/v1/")) return await handleAuth(req, res, url, claims);
    if (url.pathname === "/__test/otp") return send(res, 200, { code: otpCodes.get(String(url.searchParams.get("email")).toLowerCase()) ?? null });
    if (url.pathname.startsWith("/storage/v1/")) {
      if (!claims && !url.pathname.startsWith("/storage/v1/object/public/")) return send(res, 400, { message: "missing auth" });
      return await handleStorage(req, res, url, claims ?? { role: "anon" });
    }
    send(res, 404, { message: "not found" });
  } catch (err) {
    if (process.env.SHIM_DEBUG) console.error(err);
    pgError(res, err, claims);
  }
});

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  server.listen(PORT, "127.0.0.1", () => console.log(`supabase test shim listening on http://127.0.0.1:${PORT}`));
}
