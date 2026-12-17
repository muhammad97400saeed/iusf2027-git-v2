import { describe, expect, it } from "vitest";
import { canViewAbstract, canViewProject, canViewSubmission, partnerFaculties } from "@/lib/auth/faculty-access";

const [eng, cs, pt, pharmacy] = ["eng", "cs", "pt", "pharmacy"];
const engineer = (...allowed: string[]) => ({ role: "read_only", assignedFacultyId: eng, allowedFacultyIds: allowed });

describe("access to submissions by faculty", () => {
  // Assigned Engineering, allowed Computers & IT and Physical Therapy
  it.each([
    ["Engineering only", [eng], true],
    ["Engineering + Computers", [eng, cs], true],
    ["Engineering + Physical Therapy", [eng, pt], true],
    ["Engineering + Computers + Pharmacy", [eng, cs, pharmacy], true],
    ["Computers only", [cs], false],
    ["Physical Therapy only", [pt], false],
    ["Computers + Physical Therapy", [cs, pt], false],
    ["Engineering + Pharmacy", [eng, pharmacy], false],
  ])("project of %s", (_name, faculties, expected) => {
    expect(canViewProject(engineer(cs, pt), faculties)).toBe(expected);
    expect(canViewSubmission(engineer(cs, pt), "project", faculties)).toBe(expected);
  });

  it("abstracts: the assigned faculty only, never an allowed one", () => {
    for (const user of [engineer(), engineer(cs, pt), engineer(eng, cs)]) {
      expect([eng, cs, pt, pharmacy].map((f) => canViewAbstract(user, f))).toEqual([true, false, false, false]);
      expect(canViewSubmission(user, "abstract", [eng])).toBe(true);
      expect(canViewSubmission(user, "abstract", [cs])).toBe(false);
    }
  });

  it.each<[string, string[]]>([
    ["nothing allowed", []],
    ["only the assigned faculty ticked", [eng]],
  ])("%s: the own faculty stays visible, joint projects don't open", (_name, allowed) => {
    expect(canViewProject(engineer(...allowed), [eng])).toBe(true);
    expect(canViewProject(engineer(...allowed), [eng, cs])).toBe(false);
    expect(partnerFaculties(engineer(...allowed))).toEqual([]);
  });

  it("nothing is visible without an assigned faculty", () => {
    const user = { role: "conference_admin", assignedFacultyId: null, allowedFacultyIds: [eng, cs] };
    expect(partnerFaculties(user)).toEqual([]);
    expect(canViewProject(user, [eng, cs])).toBe(false);
    expect(canViewProject(user, [eng])).toBe(false);
    expect(canViewAbstract(user, eng)).toBe(false);
  });

  it("a Super Admin sees everything", () => {
    const boss = { role: "super_admin", assignedFacultyId: null, allowedFacultyIds: [] };
    expect(canViewProject(boss, [pt])).toBe(true);
    expect(canViewAbstract(boss, cs)).toBe(true);
  });
});
