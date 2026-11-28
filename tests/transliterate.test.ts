import { describe, expect, it } from "vitest";
import { normalizeRomanUrdu, romanToUrdu, romanize, urduSlug } from "../src/transliterate.js";

describe("romanize", () => {
  it("transliterates dictionary words", () => {
    expect(romanize("آپ کیسے ہیں")).toBe("aap kaisay hain");
    expect(romanize("آپ کیسے ہیں", { capitalize: true })).toBe("Aap kaisay hain");
  });

  it("falls back to rules outside the dictionary", () => {
    // Rule output is approximate by design — assert only that it is Latin and non-empty.
    const out = romanize("سائنسدان");
    expect(out).toMatch(/^[a-z' ]+$/u);
  });

  it("handles aspirated consonants as digraphs", () => {
    expect(romanize("بھائی")).toContain("bh");
    expect(romanize("چھوٹا")).toContain("chh");
  });

  it("ignores diacritics and preserves spacing", () => {
    expect(romanize("مُحَمَّد")).toBe(romanize("محمد"));
    expect(romanize("")).toBe("");
  });

  it("uses dictionary entries when Urdu punctuation is attached", () => {
    expect(romanize("پاکستان، کراچی۔")).toBe("pakistan، karachi۔");
    expect(romanize("آپ کیسے ہیں؟")).toBe("aap kaisay hain؟");
  });

  it("preserves digits, Latin text, and non-letter Arabic symbols", () => {
    expect(romanize("123 کتابیں ABC")).toBe("123 katabein ABC");
    expect(romanize("محمد 🙂")).toBe("muhammad 🙂");
  });
});

describe("romanToUrdu", () => {
  it("converts dictionary phrases", () => {
    expect(romanToUrdu("mera naam zaid hai")).toBe("میرا نام زید ہے");
  });

  it("accepts alternate Roman spellings of the same word", () => {
    expect(romanToUrdu("hai")).toBe(romanToUrdu("hay"));
    expect(romanToUrdu("aap")).toBe(romanToUrdu("ap"));
  });

  it("is case-insensitive and keeps spacing", () => {
    expect(romanToUrdu("Mera Naam")).toBe("میرا نام");
    expect(romanToUrdu("")).toBe("");
  });

  it("uses dictionary words when punctuation is attached and preserves other characters", () => {
    expect(romanToUrdu("Mera, naam! 123 🙂")).toBe("میرا, نام! 123 🙂");
    expect(romanToUrdu("hay?")).toBe("ہے?");
  });

  it("uses approximate letter rules for unknown words", () => {
    expect(romanToUrdu("qwerty!")).toBe("قورتی!");
  });

  it("uses fallback rules for inherited object property names", () => {
    expect(romanToUrdu("constructor")).toBe("cنسترcتر");
    expect(romanToUrdu("toString")).toBe("تسترنگ");
  });
});

describe("normalizeRomanUrdu", () => {
  it("canonicalizes known spelling variants without translating", () => {
    expect(normalizeRomanUrdu("hay, kese ho?")).toBe("hai, kaisay ho?");
    expect(normalizeRomanUrdu("kia kar ho")).toBe("kya kar ho");
  });

  it("preserves punctuation, whitespace, and straightforward capitalization", () => {
    expect(normalizeRomanUrdu("Hay!\nMAIN aa raha hoon.")).toBe("Hai!\nMEIN aa raha hoon.");
  });

  it("leaves unknown words and short ambiguous spellings unchanged", () => {
    expect(normalizeRomanUrdu("he said ap can go")).toBe("he said ap can go");
    expect(normalizeRomanUrdu("constructor toString")).toBe("constructor toString");
  });

  it("accepts case-insensitive custom variants and overrides", () => {
    expect(
      normalizeRomanUrdu("KYA yaar", {
        customVariants: { kya: "kiya", YAAR: "yaar dost" },
      }),
    ).toBe("KIYA yaar dost");
  });

  it("returns empty input unchanged", () => {
    expect(normalizeRomanUrdu("")).toBe("");
  });
});

describe("urduSlug", () => {
  it("produces a Latin slug", () => {
    expect(urduSlug("میرا پہلا مضمون")).toBe("mera-pehla-mazmoon");
  });

  it("drops punctuation and collapses separators", () => {
    expect(urduSlug("آپ کیسے ہیں؟")).toBe("aap-kaisay-hain");
  });

  it("can keep the Urdu script instead", () => {
    expect(urduSlug("میرا پہلا مضمون", { preserveUrdu: true })).toBe("میرا-پہلا-مضمون");
  });

  it("honours separator and maxLength, cutting at a word boundary", () => {
    expect(urduSlug("میرا پہلا مضمون", { separator: "_" })).toBe("mera_pehla_mazmoon");
    expect(urduSlug("میرا پہلا مضمون", { maxLength: 12 })).toBe("mera-pehla");
  });

  it("returns empty for empty input", () => {
    expect(urduSlug("")).toBe("");
  });

  it("keeps digits in the slug", () => {
    expect(urduSlug("مضمون 2 اور 3")).toBe("mazmoon-2-aur-3");
  });

  it("cuts at a word boundary even when maxLength lands mid-word", () => {
    expect(urduSlug("میرا پہلا مضمون", { maxLength: 7 })).toBe("mera");
    expect(urduSlug("میرا پہلا مضمون بہت لمبا ہے", { preserveUrdu: true, maxLength: 8 })).toBe("میرا");
  });

  it("drops punctuation from Urdu-preserving slugs", () => {
    expect(urduSlug("میرا پہلا مضمون!", { preserveUrdu: true })).toBe("میرا-پہلا-مضمون");
  });
});

describe("romanize rule layer", () => {
  it("treats word-initial alef as a vowel carrier", () => {
    // Neither word is in the dictionary, so this exercises the rules, not lookups.
    expect(romanize("اسرار")).toBe("asrar");
    expect(romanize("اذکار")).toBe("azkar");
  });

  it("keeps digits inside words", () => {
    expect(romanize("مضمون 2")).toBe("mazmoon 2");
  });

  it("collapses newlines into spaces via normalization", () => {
    expect(romanize("پہلا\nدوسرا")).toBe("pehla dosra");
  });
});

describe("romanToUrdu punctuation", () => {
  it("keeps punctuation and spacing while looking up each word", () => {
    expect(romanToUrdu("mera naam, zaid hai!")).toBe("میرا نام, زید ہے!");
    expect(romanToUrdu("mera  naam")).toBe("میرا  نام");
  });
});
