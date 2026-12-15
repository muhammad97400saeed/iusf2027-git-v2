import { describe, expect, it } from "vitest";
import { countWords, normalizeGithubUrl, normalizePhone, normalizeSpace, normalizeUrl, whatsappLink } from "@/lib/validation/text";

describe("countWords", () => {
  it.each([
    ["", 0],
    ["   ", 0],
    ["one", 1],
    ["  two   words ", 2],
    ["line\nbreak\ttab", 3],
    ["الذكاء الاصطناعي في خدمة الإنسان", 5],
    ["mixed النص and text", 4],
    ["non breaking​zero-width", 3],
  ])("%j has %i words", (text, n) => {
    expect(countWords(text)).toBe(n);
  });

  it("counts exactly 250 words", () => {
    expect(countWords(Array.from({ length: 250 }, () => "w").join(" "))).toBe(250);
  });
});

describe("normalisers", () => {
  it("collapses whitespace", () => {
    expect(normalizeSpace("  a \n b  ")).toBe("a b");
  });
  it("normalises WhatsApp numbers", () => {
    expect(normalizePhone("+20 (100) 123-4567")).toBe("+201001234567");
    expect(normalizePhone("0020 100 123 4567")).toBe("+201001234567");
    expect(normalizePhone("010.0123.4567")).toBe("01001234567");
  });
  it("builds wa.me links, adding +20 to local Egyptian numbers", () => {
    expect(whatsappLink("01001234567")).toBe("https://wa.me/201001234567");
    expect(whatsappLink("+44 7700 900123")).toBe("https://wa.me/447700900123");
  });
  it("normalises GitHub URLs", () => {
    expect(normalizeGithubUrl("github.com/a/b.git/")).toBe("https://github.com/a/b");
    expect(normalizeGithubUrl("http://github.com/a/b")).toBe("https://github.com/a/b");
  });
  it("adds https:// to bare links", () => {
    expect(normalizeUrl("youtu.be/x")).toBe("https://youtu.be/x");
    expect(normalizeUrl("https://vimeo.com/1")).toBe("https://vimeo.com/1");
  });
});
