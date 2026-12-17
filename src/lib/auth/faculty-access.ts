import type { SubmissionType } from "@/lib/data/admin";

/**
 * Which submissions an admin may see.
 *
 * The database decides: private.visible_submissions() holds this same rule, and
 * every list, detail, change, export and statistic goes through it. These
 * functions only tell the pages what to show and which reviewers to offer.
 */
export interface FacultyAccess {
  role: string;
  assignedFacultyId: string | null;
  allowedFacultyIds: readonly string[];
}

/** The allowed faculties that count: other ones than the assigned faculty, and none without an assigned faculty. */
export function partnerFaculties({ assignedFacultyId, allowedFacultyIds }: Omit<FacultyAccess, "role">): string[] {
  return assignedFacultyId ? allowedFacultyIds.filter((id) => id !== assignedFacultyId) : [];
}

/**
 * Super Admins see everything. Everybody else sees only joint projects that
 * include their assigned faculty and at least one other allowed faculty, so
 * never an abstract and never a project of a single faculty.
 */
export function canViewSubmission(user: FacultyAccess, type: SubmissionType, facultyIds: readonly string[]): boolean {
  if (user.role === "super_admin") return true;
  if (type !== "project" || !user.assignedFacultyId) return false;
  return facultyIds.includes(user.assignedFacultyId) && partnerFaculties(user).some((id) => facultyIds.includes(id));
}
