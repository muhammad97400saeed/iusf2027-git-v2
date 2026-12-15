import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { databaseUrl } from "@/lib/env";
import { createPrismaClient } from "./client";

/**
 * Prisma Client for the website, limited by Row Level Security.
 *
 * Every query runs in its own transaction that first switches to one of the
 * Supabase roles and sets the user's id, the same way the Supabase Data API
 * does. The policies, grants and functions in supabase/migrations therefore
 * decide what each query may read or change. The unrestricted client is
 * private to this file on purpose.
 */
export type Db = Omit<PrismaClient, "$transaction" | "$extends" | "$connect" | "$disconnect" | "$on">;

type Role = "anon" | "authenticated" | "service_role";

// One connection pool per server process, kept across hot reloads in development.
const store = globalThis as typeof globalThis & { iusfPrisma?: PrismaClient };

function connection(): PrismaClient {
  if (!store.iusfPrisma) {
    const url = databaseUrl();
    if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
    store.iusfPrisma = createPrismaClient(url);
  }
  return store.iusfPrisma;
}

function runAs(role: Role, userId?: string): Db {
  const prisma = connection();
  const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
  return prisma.$extends({
    query: {
      async $allOperations({ args, query }) {
        // "true" = until the end of this transaction, so nothing leaks to the
        // next query that uses the same connection. UTC because Prisma's driver
        // sends and reads times without their time zone.
        const [, result] = await prisma.$transaction([
          prisma.$executeRaw`select set_config('role', ${role}, true), set_config('request.jwt.claims', ${claims}, true), set_config('TimeZone', 'UTC', true)`,
          query(args),
        ]);
        return result;
      },
    },
  }) as unknown as Db;
}

/** A visitor: published website content only. */
export const dbAsAnon = () => runAs("anon");

/**
 * A signed-in person. Only pass an id that Supabase Auth has just verified
 * (`auth.getUser()` or a successful sign-in), never one from a cookie or form.
 */
export const dbAsUser = (userId: string) => runAs("authenticated", userId);

/** The server itself. Not limited by Row Level Security: check permissions first. */
export const dbAsService = () => runAs("service_role");
