import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/admin";

/** Best-effort client IP (Vercel sets x-forwarded-for / x-real-ip). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Constant-time comparison of two secrets of any length. */
export function secretsMatch(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y) && a.length === b.length;
}

/**
 * Database-backed fixed-window rate limit (private.rate_limit_hits).
 * Returns true when the caller is over the limit. Keys are hashed, so no IPs
 * or emails are stored. `failOpen` decides what happens if the check fails.
 */
export async function overLimit(scope: string, parts: string[], max: number, windowSeconds: number, failOpen = true) {
  const service = createServiceClient();
  if (!service) return !failOpen;
  const { data, error } = await service.rpc("check_rate_limit", {
    p_key: `${scope}:${sha256(parts.join("|").toLowerCase()).slice(0, 40)}`,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error(`[rate-limit:${scope}]`, error.message);
    return !failOpen;
  }
  return data === false;
}
