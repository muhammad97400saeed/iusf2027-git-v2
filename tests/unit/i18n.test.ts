import { describe, expect, it } from "vitest";
import en from "@/lib/i18n/dictionaries/en";
import ar from "@/lib/i18n/dictionaries/ar";

type Tree = Record<string, unknown>;
function flatten(obj: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (out[`${key}.${i}`] = String(item)));
    else if (v && typeof v === "object") Object.assign(out, flatten(v as Tree, key));
    else out[key] = String(v);
  }
  return out;
}
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe("translations", () => {
  const E = flatten(en as unknown as Tree);
  const A = flatten(ar as unknown as Tree);

  it("English and Arabic have exactly the same keys", () => {
    expect(Object.keys(A).sort()).toEqual(Object.keys(E).sort());
  });
  it("no translation is empty", () => {
    for (const [k, v] of [...Object.entries(E), ...Object.entries(A)]) expect(v.trim(), k).not.toBe("");
  });
  it("placeholders match between languages", () => {
    for (const k of Object.keys(E)) expect(placeholders(A[k]), k).toEqual(placeholders(E[k]));
  });
  it("Arabic strings are actually Arabic (except brand / technical terms)", () => {
    const allowedLatin = new Set(["common.switchLanguage", "common.switchLanguageLabel", "home.centerLabel", "forms.fields.facultyThemesGroup"]);
    for (const [k, v] of Object.entries(A)) {
      if (allowedLatin.has(k)) continue;
      expect(/[؀-ۿ]/.test(v), `${k}: ${v}`).toBe(true);
    }
  });
});
