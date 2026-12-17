import { describe, expect, it } from "vitest";
import { canViewSubmission, partnerFaculties } from "@/lib/auth/faculty-access";

const [eng, cs, pt, pharmacy] = ["eng", "cs", "pt", "pharmacy"];
const engineer = (...allowed: string[]) => ({ role: "read_only", assignedFacultyId: eng, allowedFacultyIds: allowed });

describe("access to submissions by faculty", () => {
  it.each([
    ["a joint project of both faculties", [cs], [eng, cs], true],
    ["a project of the assigned faculty only", [cs], [eng], false],
    ["a project of the allowed faculty only", [cs], [cs], false],
    ["a joint project without the assigned faculty", [cs], [cs, pt], false],
    ["a joint project with a faculty that is not allowed", [cs], [eng, pharmacy], false],
    ["a joint project of both and a third faculty", [cs], [eng, cs, pharmacy], true],
    ["a joint project with the second allowed faculty", [cs, pharmacy], [eng, pharmacy], true],
    ["a joint project with a faculty outside the two allowed ones", [cs, pharmacy], [eng, pt], false],
    ["a joint project of two allowed faculties without the assigned one", [cs, pt], [cs, pt], false],
    ["a project of the assigned faculty, which is ticked as allowed too", [eng], [eng], false],
    ["a joint project when only the assigned faculty is ticked", [eng], [eng, cs], false],
    ["a joint project when nothing is allowed", [], [eng, cs], false],
  ])("%s", (_name, allowed, faculties, expected) => {
    expect(canViewSubmission(engineer(...allowed), "project", faculties)).toBe(expected);
  });

  it("abstracts are for Super Admins only, whatever the faculties", () => {
    for (const faculty of [eng, cs]) expect(canViewSubmission(engineer(eng, cs), "abstract", [faculty])).toBe(false);
  });

  it("nothing is visible without an assigned faculty", () => {
    const user = { role: "conference_admin", assignedFacultyId: null, allowedFacultyIds: [eng, cs] };
    expect(partnerFaculties(user)).toEqual([]);
    expect(canViewSubmission(user, "project", [eng, cs])).toBe(false);
  });

  it("a Super Admin sees everything", () => {
    const boss = { role: "super_admin", assignedFacultyId: null, allowedFacultyIds: [] };
    expect(canViewSubmission(boss, "project", [pt])).toBe(true);
    expect(canViewSubmission(boss, "abstract", [cs])).toBe(true);
  });
});
