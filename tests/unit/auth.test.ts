import { afterEach, describe, expect, it } from "vitest";
import { checkPassword } from "@/lib/auth/password";
import { idleTimeoutMinutes, maxSessionHours, sessionVerdict } from "@/lib/auth/session";
import { PERMISSIONS, RESERVED_PERMISSIONS, SYSTEM_ROLES, isPermission } from "@/lib/data/types";
import { readFileSync } from "node:fs";

describe("password policy", () => {
  it("accepts a password of 6 or more characters mixing three character classes", () => {
    expect(checkPassword("Forum-2027-review", "Forum-2027-review", "dr.salma@iu.edu.eg")).toBeNull();
    expect(checkPassword("correct horse battery 9", "correct horse battery 9")).toBeNull();
    expect(checkPassword("Abc-12", "Abc-12")).toBeNull(); // the shortest allowed
  });
  it("rejects short, simple, email-based and mismatched passwords", () => {
    expect(checkPassword("Ab-12", "Ab-12")).toBe("too_short");
    expect(checkPassword("alllowercaseletters", "alllowercaseletters")).toBe("too_simple");
    expect(checkPassword("aaaaaaaaaaaaaaaa", "aaaaaaaaaaaaaaaa")).toBe("too_simple");
    expect(checkPassword("Salma.Hassan-2027", "Salma.Hassan-2027", "salma.hassan@iu.edu.eg")).toBe("contains_email");
    expect(checkPassword("Forum-2027-review", "Forum-2027-reviev")).toBe("mismatch");
    expect(checkPassword("A1-".repeat(30), "A1-".repeat(30))).toBe("too_long");
  });
});

describe("admin session policy", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it("uses 30 minutes idle and 12 hours maximum by default", () => {
    delete process.env.ADMIN_IDLE_TIMEOUT_MINUTES;
    delete process.env.ADMIN_MAX_SESSION_HOURS;
    expect(idleTimeoutMinutes()).toBe(30);
    expect(maxSessionHours()).toBe(12);
  });

  it("clamps configured values to safe bounds", () => {
    process.env.ADMIN_IDLE_TIMEOUT_MINUTES = "1";
    process.env.ADMIN_MAX_SESSION_HOURS = "100000";
    expect(idleTimeoutMinutes()).toBe(5);
    expect(maxSessionHours()).toBe(720);
  });

  it("ends idle and over-long sessions", () => {
    const now = Date.UTC(2027, 0, 10, 12);
    expect(sessionVerdict(now, now - 10 * 60_000, now - 3_600_000)).toBe("ok");
    expect(sessionVerdict(now, now - 31 * 60_000, now - 3_600_000)).toBe("idle");
    expect(sessionVerdict(now, now - 60_000, now - 13 * 3_600_000)).toBe("expired");
    expect(sessionVerdict(now, null, null)).toBe("ok");
  });
});

describe("permission catalogue", () => {
  const migration = readFileSync("supabase/migrations/20261213000600_access_control.sql", "utf8");

  it("matches the permissions seeded by the database", () => {
    for (const p of PERMISSIONS) expect(migration).toContain(`('${p}',`);
    const seeded = [...migration.matchAll(/^\s+\('([a-z]+\.[a-z_]+)',\s+'[a-z]+',/gm)].map((m) => m[1]);
    expect(seeded.sort()).toEqual([...PERMISSIONS].sort());
  });

  it("keeps users and audit reserved for super admins, and seeds the four system roles", () => {
    expect(RESERVED_PERMISSIONS.sort()).toEqual(["audit.view", "users.manage"]);
    expect(migration).toMatch(/\('users\.manage',\s+'system',.*false, 310\)/);
    for (const r of SYSTEM_ROLES) expect(migration).toContain(`('${r}',`);
    expect(isPermission("submissions.review")).toBe(true);
    expect(isPermission("submissions.everything")).toBe(false);
  });
});
