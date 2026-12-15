import "server-only";
import { dbAsService } from "@/lib/db";
import { dbError } from "@/lib/db/errors";
import { serviceRoleKey } from "@/lib/env";

/**
 * The first-Super-Admin setup page is available only while
 *  - ADMIN_SETUP_TOKEN (24+ characters) is set on the server, and
 *  - no active super admin exists.
 * Remove the token once setup is done.
 */
export async function setupAvailable(): Promise<boolean> {
  const token = process.env.ADMIN_SETUP_TOKEN ?? "";
  if (token.length < 24) return false;
  if (!serviceRoleKey()) return false; // needed to create the account
  try {
    return (await dbAsService().adminUser.count({ where: { role: "super_admin", is_active: true } })) === 0;
  } catch (e) {
    dbError("setup", e);
    return false;
  }
}
