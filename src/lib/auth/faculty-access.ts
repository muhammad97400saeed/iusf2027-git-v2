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

/** Abstracts belong to one faculty: only its own admins and Super Admins see them. */
export function canViewAbstract(user: FacultyAccess, facultyId: string): boolean {
  return user.role === "super_admin" || user.assignedFacultyId === facultyId;
}

/**
 * Projects of the assigned faculty alone, and joint projects of the assigned
 * faculty with at least one other allowed faculty.
 */
export function canViewProject(user: FacultyAccess, facultyIds: readonly string[]): boolean {
  if (user.role === "super_admin") return true;
  if (!user.assignedFacultyId || !facultyIds.includes(user.assignedFacultyId)) return false;
  const others = facultyIds.filter((id) => id !== user.assignedFacultyId);
  return others.length === 0 || partnerFaculties(user).some((id) => others.includes(id));
}

export function canViewSubmission(user: FacultyAccess, type: SubmissionType, facultyIds: readonly string[]): boolean {
  return type === "project" ? canViewProject(user, facultyIds) : facultyIds.some((id) => canViewAbstract(user, id));
}
