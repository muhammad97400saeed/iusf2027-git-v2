import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";

const SAFE_NEXT = /^\/(en|ar)\/(admin|account)(\/[A-Za-z0-9/_-]*)?$/;

/**
 * Supabase Auth redirect target (password recovery, invitations and student
 * magic links). Exchanges the one-time code for a session cookie, then
 * continues to `next` — only ever a path inside /admin or /account.
 * Add <site>/auth/callback to Supabase → Authentication → URL Configuration.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/en/admin";
  const next = SAFE_NEXT.test(nextParam) ? nextParam : "/en/admin";
  const locale = next.slice(1, 3);
  const isStudent = next.split("/")[2] === "account";

  if (code) {
    const supabase = await createSessionClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(
    new URL(isStudent ? `/${locale}/account/sign-in?error=link` : `/${locale}/admin/reset-password`, url.origin),
  );
}
