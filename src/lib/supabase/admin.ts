import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, serviceRoleKey } from "@/lib/env";

/**
 * Service-role client, used only to create admin accounts in Supabase Auth
 * after the caller was verified as super_admin (or with the setup token).
 * Tables are read and written with Prisma: see src/lib/db.
 * Never import this module from a Client Component.
 */
export function createServiceClient(): SupabaseClient | null {
  const key = serviceRoleKey();
  if (!env.supabaseUrl || !key) return null;
  return createClient(env.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
