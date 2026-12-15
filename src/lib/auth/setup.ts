import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * The first-Super-Admin setup page is available only while
 *  - ADMIN_SETUP_TOKEN (24+ characters) is set on the server, and
 *  - no active super admin exists.
 * Remove the token once setup is done.
 */
export async function setupAvailable(): Promise<boolean> {
  const token = process.env.ADMIN_SETUP_TOKEN ?? "";
  if (token.length < 24) return false;
  const service = createServiceClient();
  if (!service) return false;
  const { count, error } = await service
    .from("admin_users")
    .select("user_id", { count: "exact", head: true })
    .eq("role", "super_admin")
    .eq("is_active", true);
  return !error && (count ?? 0) === 0;
}
