/**
 * Environment variables. Public values are inlined into the browser bundle;
 * SUPABASE_SERVICE_ROLE_KEY is read on the server only and must never be
 * prefixed with NEXT_PUBLIC_.
 */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

export function serviceRoleKey(): string | undefined {
  if (typeof window !== "undefined") {
    throw new Error("The service role key must never be read in the browser.");
  }
  return process.env.SUPABASE_SERVICE_ROLE_KEY || undefined;
}
