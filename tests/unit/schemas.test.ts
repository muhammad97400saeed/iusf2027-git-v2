import { describe, expect, it } from "vitest";
import { validateAbstract, validateProject, type MemberInput } from "@/lib/validation/schemas";
import { FALLBACK_SETTINGS, toFormSettings, type FormSettings } from "@/lib/data/types";

const settings: FormSettings = {
  abstractWordLimit: 250,
  projectWordLimit: 250,
  minTeamMembers: 1,
  maxTeamMembers: null,
  requireVideoUrl: false,
  requireGithubUrl: false,
};
const CS = "f0000000-0000-4000-8000-000000000001";
const ENG = "f0000000-0000-4000-8000-000000000002";
const CS1 = "a1000000-0000-4000-8000-000000000001";
const CS2 = "a1000000-0000-4000-8000-000000000002";
const ENG1 = "a2000000-0000-4000-8000-000000000001";
const CONFERENCE = "c0000000-0000-4000-8000-000000000001";
const ctx = {
  facultyIds: [CS, ENG],
  themes: [
    { id: CS1, faculty_id: CS },
    { id: CS2, faculty_id: CS },
    { id: ENG1, faculty_id: ENG },
    { id: CONFERENCE, faculty_id: null },
  ],
};
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const m = (student_id: string, full_name: string, is_leader = false): MemberInput => ({ key: student_id, student_id, full_name, is_leader });

const abstract = (over: Record<string, unknown> = {}) => ({
  idempotency_key: "11111111-1111-4111-8111-111111111111",
  locale: "en",
  group_name: "Team A",
  faculty_id: CS,
  theme_ids: [CS1],
  abstract: words(100),
  supervisor_name: "Dr. S",
  whatsapp: "+20 100 123 4567",
  members: [m("S-1", "Ali Hassan", true), m("S-2", "Mona Adel")],
  ...over,
});

describe("validateAbstract", () => {
  it("accepts a valid abstract and normalises fields", () => {
    const r = validateAbstract(abstract({ group_name: "  Team   A " }), settings, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.group_name).toBe("Team A");
      expect(r.data.whatsapp).toBe("+201001234567");
    }
  });

  it("accepts several themes of the faculty", () => {
    const r = validateAbstract(abstract({ theme_ids: [CS2, CS1] }), settings, ctx);
    expect(r.ok && r.data.theme_ids).toEqual([CS2, CS1]);
  });

  it.each([
    [{ abstract: words(251) }, "abstract", "word_limit"],
    [{ abstract: words(5) }, "abstract", "too_short"],
    [{ abstract: "" }, "abstract", "required"],
    [{ theme_ids: [] }, "theme_ids", "required"],
    [{ theme_ids: [ENG1] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: [CS1, ENG1] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: [CS1, CS1] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: [CONFERENCE] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: ["no-such-theme"] }, "theme_ids", "invalid_theme"],
    [{ faculty_id: ENG }, "theme_ids", "invalid_theme"],
    [{ theme_ids: CS1 }, "form", "invalid_payload"],
    [{ theme_ids: undefined, theme_id: CS1 }, "form", "invalid_payload"],
    [{ faculty_id: "" }, "faculty_id", "required"],
    [{ faculty_id: "f0000000-0000-4000-8000-000000000099" }, "faculty_id", "invalid_faculty"],
    [{ whatsapp: "123" }, "whatsapp", "invalid_phone"],
    [{ group_name: "" }, "group_name", "required"],
    [{ members: [] }, "members", "too_few"],
    [{ members: [m("S-1", "Ali"), m("S-2", "Mona")] }, "members", "leader_required"],
    [{ members: [m("S-1", "Ali", true), m("S-2", "Mona", true)] }, "members", "single_leader"],
    [{ members: [m("ab-1", "Ali", true), m("AB-1", "Mona")] }, "members.1.student_id", "duplicate_student_id"],
    [{ members: [m("x", "Ali", true)] }, "members.0.student_id", "invalid_student_id"],
    [{ members: [m("S-1", "", true)] }, "members.0.full_name", "required"],
  ])("rejects %j", (over, field, code) => {
    const r = validateAbstract(abstract(over), settings, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[field]).toBe(code);
  });

  it("applies configurable team limits", () => {
    const r = validateAbstract(abstract(), { ...settings, maxTeamMembers: 1 }, ctx);
    expect(!r.ok && r.errors.members).toBe("too_many");
  });

  it("rejects malformed payloads", () => {
    const r = validateAbstract({ nope: true }, settings, ctx);
    expect(!r.ok && r.errors.form).toBe("invalid_payload");
  });
});

const project = (over: Record<string, unknown> = {}) => ({
  ...abstract(),
  faculty_ids: [CS, ENG],
  theme_ids: [CS1, ENG1],
  title: "Smart irrigation",
  description: words(80),
  video_url: "youtu.be/abc",
  github_url: "github.com/team/repo.git",
  ...over,
});

describe("validateProject", () => {
  it("accepts one faculty", () => {
    expect(validateProject(project({ faculty_ids: [CS], theme_ids: [CS1, CS2] }), settings, ctx).ok).toBe(true);
  });
  it("accepts several faculties and themes from any of them", () => {
    expect(validateProject(project({ theme_ids: [ENG1] }), settings, ctx).ok).toBe(true);
    const r = validateProject(project(), settings, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.video_url).toBe("https://youtu.be/abc");
      expect(r.data.github_url).toBe("https://github.com/team/repo");
    }
  });
  it.each([
    [{ faculty_ids: [] }, "faculty_ids", "required"],
    [{ faculty_ids: [CS, CS] }, "faculty_ids", "invalid_faculty"],
    [{ faculty_ids: [CS] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: [] }, "theme_ids", "required"],
    [{ theme_ids: [CS1, CS1] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: [CS1, CONFERENCE] }, "theme_ids", "invalid_theme"],
    [{ theme_ids: [CS1, "x"] }, "theme_ids", "invalid_theme"],
    [{ github_url: "https://gitlab.com/a/b" }, "github_url", "invalid_github"],
    [{ video_url: "not a url" }, "video_url", "invalid_url"],
    [{ title: "x" }, "title", "required"],
    [{ description: words(300) }, "description", "word_limit"],
  ])("rejects %j", (over, field, code) => {
    const r = validateProject(project(over), settings, ctx);
    expect(!r.ok && r.errors[field]).toBe(code);
  });
  it("enforces mandatory links when configured", () => {
    const r = validateProject(project({ video_url: "", github_url: "" }), { ...settings, requireVideoUrl: true, requireGithubUrl: true }, ctx);
    expect(!r.ok && r.errors.video_url).toBe("required");
    expect(!r.ok && r.errors.github_url).toBe("required");
    expect(validateProject(project({ video_url: "", github_url: "" }), settings, ctx).ok).toBe(true);
  });
  it("always requires both links on the website, also when the stored settings do not", () => {
    const site = toFormSettings({ ...FALLBACK_SETTINGS, require_video_url: false, require_github_url: false });
    const r = validateProject(project({ video_url: "", github_url: " " }), site, ctx);
    expect(!r.ok && r.errors).toEqual({ video_url: "required", github_url: "required" });
    expect(validateProject(project(), site, ctx).ok).toBe(true);
  });
});
