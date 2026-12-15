import "server-only";

interface DriverCause {
  originalCode?: string;
  originalMessage?: string;
}

export interface DbError {
  /** SQLSTATE such as "42501" or "23505"; undefined when Postgres did not answer. */
  code?: string;
  message: string;
}

/**
 * For catch blocks around queries: writes the failure to the server log and
 * returns the Postgres error code and message. Never show Prisma's own message
 * to visitors, it repeats the query.
 */
export function dbError(scope: string, e: unknown): DbError {
  const error = e as Error & { cause?: DriverCause; meta?: { driverAdapterError?: { cause?: DriverCause } } };
  // Prisma wraps the driver's error, except when a deferred constraint fails at COMMIT.
  const cause = error.meta?.driverAdapterError?.cause ?? error.cause;
  const result = { code: cause?.originalCode, message: cause?.originalMessage ?? error.message };
  console.error(`[${scope}] database error`, result.code ?? error.name, result.message);
  return result;
}
