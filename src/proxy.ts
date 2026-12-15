import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import { createProxyClient, hasAuthCookie } from "@/lib/supabase/proxy-session";
import { isSupabaseConfigured } from "@/lib/env";
import {
  ADMIN_SEEN_COOKIE,
  ADMIN_SINCE_COOKIE,
  maxSessionHours,
  sessionCookieOptions,
  sessionVerdict,
} from "@/lib/auth/session";

/** Admin pages reachable without a session. */
const PUBLIC_ADMIN_PAGES = new Set(["login", "forgot-password", "reset-password", "setup"]);
/** Public pages that read the (optional) student session. */
const STUDENT_SECTIONS = new Set(["account", "submit"]);

function preferredLocale(request: NextRequest): Locale {
  const fromCookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  const header = request.headers.get("accept-language") ?? "";
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .filter((x) => x.tag)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of ranked) {
    if (tag.startsWith("ar")) return "ar";
    if (tag.startsWith("en")) return "en";
  }
  return defaultLocale;
}

function copyCookies(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) to.cookies.set(cookie);
  return to;
}

async function adminGate(request: NextRequest, locale: Locale, page: string) {
  const { supabase, response } = createProxyClient(request);
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  const isPublicPage = PUBLIC_ADMIN_PAGES.has(page);
  const toLogin = (reason?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/admin/login`;
    const q = new URLSearchParams();
    if (!isPublicPage) q.set("next", request.nextUrl.pathname);
    if (reason) q.set("reason", reason);
    url.search = q.size ? `?${q}` : "";
    return copyCookies(response(), NextResponse.redirect(url));
  };

  if (!user) {
    const res = isPublicPage ? response() : toLogin();
    res.cookies.delete(ADMIN_SEEN_COOKIE);
    res.cookies.delete(ADMIN_SINCE_COOKIE);
    return res;
  }

  // Idle timeout and maximum session length.
  const now = Date.now();
  const num = (name: string) => {
    const n = Number(request.cookies.get(name)?.value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const verdict = sessionVerdict(now, num(ADMIN_SEEN_COOKIE), num(ADMIN_SINCE_COOKIE));
  if (verdict !== "ok") {
    await supabase.auth.signOut({ scope: "local" });
    const res = isPublicPage ? response() : toLogin(verdict);
    res.cookies.delete(ADMIN_SEEN_COOKIE);
    res.cookies.delete(ADMIN_SINCE_COOKIE);
    return res;
  }

  const res = response();
  const maxAge = maxSessionHours() * 3600;
  res.cookies.set(ADMIN_SEEN_COOKIE, String(now), sessionCookieOptions(maxAge));
  if (!num(ADMIN_SINCE_COOKIE)) res.cookies.set(ADMIN_SINCE_COOKIE, String(now), sessionCookieOptions(maxAge));
  return res;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const segments = pathname.split("/");
  const locale = segments[1];

  // 1. Every page lives under /en or /ar.
  if (!isLocale(locale)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${preferredLocale(request)}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  if (isSupabaseConfigured()) {
    if (segments[2] === "admin") {
      // 2. Admin area: refresh the session, require sign-in, enforce timeouts.
      response = await adminGate(request, locale, segments[3] ?? "");
      if (response.status >= 300 && response.status < 400) return response;
    } else if (STUDENT_SECTIONS.has(segments[2] ?? "") && hasAuthCookie(request)) {
      // 3. Optional student accounts: keep their session fresh.
      const { supabase, response: res } = createProxyClient(request);
      await supabase.auth.getUser();
      response = res();
    }
  }

  // 4. Remember the chosen language for the next visit to "/".
  if (request.cookies.get(LOCALE_COOKIE)?.value !== locale) {
    response.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/|api/|auth/|favicon.ico|icon|apple-icon|robots.txt|sitemap.xml|.*\\..*).*)"],
};
