/** Admin session policy, shared by the proxy and the sign-in action. */
export const ADMIN_SEEN_COOKIE = "iusf_admin_seen";
export const ADMIN_SINCE_COOKIE = "iusf_admin_since";

function minutes(name: string, fallback: number, min: number, max: number) {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Sign out after this many minutes without any admin page request (default 30). */
export const idleTimeoutMinutes = () => minutes("ADMIN_IDLE_TIMEOUT_MINUTES", 30, 5, 24 * 60);
/** Sign out this many hours after signing in, whatever the activity (default 12). */
export const maxSessionHours = () => minutes("ADMIN_MAX_SESSION_HOURS", 12, 1, 24 * 30);

export type SessionVerdict = "ok" | "idle" | "expired";

/** Decides whether an admin session has to end, from the two timestamps (ms). */
export function sessionVerdict(now: number, seen: number | null, since: number | null): SessionVerdict {
  if (since && now - since > maxSessionHours() * 3_600_000) return "expired";
  if (seen && now - seen > idleTimeoutMinutes() * 60_000) return "idle";
  return "ok";
}

export const sessionCookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: maxAgeSeconds,
});
