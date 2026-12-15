import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, serviceRoleKey } from "@/lib/env";

/**
 * Service-role client. Bypasses RLS — used only by server actions for
 * (1) calling submit_abstract / submit_project / check_rate_limit, which are
 *     not executable by browsers, and
 * (2) creating admin accounts after the caller was verified as super_admin.
 * Never import this module from a Client Component.
 */
export function createServiceClient(): SupabaseClient | null {
  const key = serviceRoleKey();
  if (!env.supabaseUrl || !key) return null;
  return createClient(env.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
