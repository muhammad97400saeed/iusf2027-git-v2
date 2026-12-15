import { PrismaPg } from "@prisma/adapter-pg";
import type { PoolConfig } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Creates a Prisma Client for a Postgres connection string.
 *
 * This client has all the rights of the database user in the URL and is NOT
 * limited by Row Level Security. It is for prisma/seed.ts and scripts/ only;
 * the website uses the role-scoped clients in ./index.ts.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg(poolConfig(connectionString)),
    errorFormat: "minimal",
    // The Prisma defaults (2 s to get a connection, 5 s per transaction) are too
    // short for a full export or a burst of submissions just before the deadline.
    transactionOptions: { maxWait: 15_000, timeout: 30_000 },
  });
}

const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "[::1]"]);

export function poolConfig(connectionString: string, ca = process.env.DATABASE_CA_CERT): PoolConfig {
  // Checked here because the error thrown by new URL() contains the whole
  // string, including the password, and would end up in the server log.
  const url = URL.canParse(connectionString) ? new URL(connectionString) : null;
  // An unencoded "#" or "%" in the password can still parse, but as another host or password.
  const unencoded = Boolean(url?.hash) || /%(?![\da-f]{2})/i.test(connectionString);
  if (!url || !/^postgres(ql)?:$/.test(url.protocol) || unencoded) {
    throw new Error(
      "DATABASE_URL is not a valid postgresql:// connection string. " +
        "Special characters in the password must be percent-encoded, for example # as %23.",
    );
  }
  // sslmode is applied here with its usual (libpq) meaning: the pg driver would
  // read "require" as "verify the certificate" and reject Supabase's own CA.
  const sslmode = url.searchParams.get("sslmode") ?? (LOCAL_HOSTS.has(url.hostname) ? "disable" : "require");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: sslmode !== "disable" && {
      ca: ca || undefined,
      rejectUnauthorized: Boolean(ca) || sslmode.startsWith("verify"),
    },
    max: 5,
    connectionTimeoutMillis: 10_000,
  };
}
