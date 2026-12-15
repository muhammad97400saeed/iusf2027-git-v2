import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSessionClient } from "@/lib/supabase/server";

const SAFE_NEXT = /^\/(en|ar)\/(admin|account)(\/[A-Za-z0-9/_-]*)?$/;
const TYPES: EmailOtpType[] = ["recovery", "invite", "email", "magiclink", "signup", "email_change"];

/**
 * Token-hash confirmation endpoint (works across devices and browsers).
 * E-mail templates (see DEPLOYMENT_GUIDE.md §9):
 *   Reset password: {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/en/admin/reset-password
 *   Invite user:    {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/en/admin/reset-password
 *   Magic link:     {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/en/account
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const typeParam = url.searchParams.get("type") as EmailOtpType | null;
  const type = typeParam && TYPES.includes(typeParam) ? typeParam : null;
  const nextParam = url.searchParams.get("next") ?? "/en/admin/reset-password";
  const next = SAFE_NEXT.test(nextParam) ? nextParam : "/en/admin/reset-password";
  const locale = next.slice(1, 3);
  const isStudent = next.split("/")[2] === "account";

  if (tokenHash && type) {
    const supabase = await createSessionClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(
    new URL(isStudent ? `/${locale}/account/sign-in?error=link` : `/${locale}/admin/reset-password`, url.origin),
  );
}
