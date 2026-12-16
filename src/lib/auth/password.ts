/** Password rules for admin accounts (also configure the same minimum in Supabase Auth). */
export const PASSWORD_MIN_LENGTH = 6; // Supabase Auth refuses anything shorter
export const PASSWORD_MAX_LENGTH = 72; // bcrypt limit used by Supabase Auth

export type PasswordProblem = "too_short" | "too_long" | "too_simple" | "contains_email" | "mismatch";

/**
 * Returns the first problem with a new password, or null when it is acceptable.
 * Requires 6+ characters with at least three of: lower case, upper case,
 * digits, symbols — and it must not contain the account's email name.
 */
export function checkPassword(password: string, confirm: string, email?: string | null): PasswordProblem | null {
  if (password.length < PASSWORD_MIN_LENGTH) return "too_short";
  if (password.length > PASSWORD_MAX_LENGTH) return "too_long";
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (classes < 3 || /^(.)\1+$/.test(password)) return "too_simple";
  const local = (email ?? "").split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && password.toLowerCase().includes(local)) return "contains_email";
  if (password !== confirm) return "mismatch";
  return null;
}
