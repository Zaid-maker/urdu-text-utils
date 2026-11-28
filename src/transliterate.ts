/**
 * Transliteration between Urdu script and Roman Urdu.
 *
 * Read this before shipping it anywhere user-visible:
 *
 * Urdu script omits short vowels, so the mapping is genuinely ambiguous —
 * کتب is `kitab` or `kutub` depending on context, and no rule table can decide
 * which. The reverse direction is worse, because Roman Urdu has no standard
 * orthography (hai / hay / he / hei all occur in the wild).
 *
 * Both transliteration directions are stable best-effort APIs: they use a
 * dictionary for known words and spelling rules for unseen ones. Roman Urdu
 * has no standard orthography, so reverse transliteration remains ambiguous.
 * Transliteration-based slugs remain experimental because they can change URLs.
 */
import { removeDiacritics, normalizeUrdu } from "./normalize.js";
import { splitWords } from "./stats.js";
import { URDU_LETTERS } from "./chars.js";
import { ROMAN_VARIANTS, WORD_DICTIONARY } from "./dictionary.js";


/** Consonant + ھ (do-chashmi heh) forms one aspirated sound, so it is matched first. */
const DIGRAPHS: Record<string, string> = {
  "بھ": "bh",
  "پھ": "ph",
  "تھ": "th",
  "ٹھ": "th",
  "جھ": "jh",
  "چھ": "chh",
  "دھ": "dh",
  "ڈھ": "dh",
  "ڑھ": "rh",
  "کھ": "kh",
  "گھ": "gh",
  "لھ": "lh",
  "مھ": "mh",
  "نھ": "nh",
  "رھ": "rh",
};

// Default per-letter roman values and vowel flags come from the shared letter
// inventory in chars.ts (URDU_LETTERS), so the rule fallback can never disagree
// with collation or normalization about what counts as an Urdu letter.
const LETTERS: Record<string, string> = {};
const VOWEL_LETTERS = new Set<string>();
for (const { ch, roman, vowel } of URDU_LETTERS) {
  LETTERS[ch] = roman;
  if (vowel) VOWEL_LETTERS.add(ch);
}

function romanizeWord(word: string): string {
  const dictionary = WORD_DICTIONARY[word];
  if (dictionary) return dictionary;

  const chars = [...word];
  const pieces: Array<{ text: string; vowel: boolean }> = [];

  for (let i = 0; i < chars.length; i++) {
    const last = i === chars.length - 1;
    const pair = chars[i]! + (chars[i + 1] ?? "");
    const digraph = DIGRAPHS[pair];
    if (digraph) {
      pieces.push({ text: digraph, vowel: false });
      i++;
      continue;
    }

    const ch = chars[i]!;

    if (i === 0 && ch === "ا") {
      // Word-initial alef is a vowel carrier: اسلام -> islam, not aislam.
      const next = chars[1];
      if (next === "و") {
        pieces.push({ text: "o", vowel: true });
        i++;
        continue;
      }
      if (next === "ی") {
        pieces.push({ text: "i", vowel: true });
        i++;
        continue;
      }
      pieces.push({ text: "a", vowel: true });
      continue;
    }

    // Word-initially و and ی are consonants, not the vowels they spell elsewhere:
    // والا -> wala, یار -> yaar.
    if (i === 0 && ch === "و") {
      pieces.push({ text: "w", vowel: false });
      continue;
    }
    if (i === 0 && ch === "ی") {
      pieces.push({ text: "y", vowel: false });
      continue;
    }

    // Word-final ہ is the -a ending, not an audible h: کمرہ -> kamra, حصہ -> hasa.
    if (last && ch === "ہ" && pieces.length > 0) {
      pieces.push({ text: "a", vowel: true });
      continue;
    }

    // Final یں is the plural/oblique ending: سڑکیں -> sarkein, not sarkin.
    if (ch === "ی" && chars[i + 1] === "ں" && i + 1 === chars.length - 1) {
      pieces.push({ text: "ein", vowel: true });
      i++;
      continue;
    }

    // ی is "i" at the end of a word (لڑکی -> larki) but "e" inside one
    // (کھیل -> khel, تیز -> tez).
    if (ch === "ی" && !last) {
      pieces.push({ text: "e", vowel: true });
      continue;
    }

    pieces.push({ text: LETTERS[ch] ?? ch, vowel: VOWEL_LETTERS.has(ch) });
  }

  // Urdu does not write short vowels, so a word starting with two consonants comes
  // out unpronounceable (رہنے -> "rhne"). One schwa after the first consonant fixes
  // the common case without cascading guesses through the rest of the word.
  if (pieces.length > 2 && !pieces[0]!.vowel && !pieces[1]!.vowel) {
    pieces.splice(1, 0, { text: "a", vowel: true });
  }

  const out = pieces.map((p) => p.text).join("");
  return out;
}

/**
 * Urdu script -> Roman Urdu.
 *
 * Best-effort Urdu -> Roman Urdu using a dictionary and spelling rules.
 * Unseen words may be ambiguous because Urdu omits short vowels; punctuation,
 * digits, and non-Urdu text are preserved.
 * @example
 * romanize("آپ کیسے ہیں") // "aap kaisay hain"
 */
export function romanize(input: string, options: { capitalize?: boolean } = {}): string {
  if (!input) return "";
  const clean = removeDiacritics(normalizeUrdu(input));
  const roman = clean.replace(/[\p{L}\p{M}]+/gu, (word) =>
    /\p{Script=Arabic}/u.test(word) ? romanizeWord(word) : word,
  );
  if (!options.capitalize) return roman;
  return roman.charAt(0).toUpperCase() + roman.slice(1);
}

export interface NormalizeRomanUrduOptions {
  /**
   * Case-insensitive spelling overrides and additions. Built-in aliases can be
   * overridden for a project's preferred spelling.
   */
  customVariants?: Readonly<Record<string, string>>;
}

/** Roman spellings seen in the wild, mapped to their Urdu word. */
const ROMAN_DICTIONARY: Record<string, string> = {};
for (const [urduWord, roman] of Object.entries(WORD_DICTIONARY)) {
  ROMAN_DICTIONARY[roman] = urduWord;
}
Object.assign(ROMAN_DICTIONARY, ROMAN_VARIANTS);

const CANONICAL_ROMAN_WORDS = new Map<string, Set<string>>();
for (const [urduWord, roman] of Object.entries(WORD_DICTIONARY)) {
  const spelling = roman.toLowerCase();
  const words = CANONICAL_ROMAN_WORDS.get(spelling) ?? new Set<string>();
  words.add(urduWord);
  CANONICAL_ROMAN_WORDS.set(spelling, words);
}

const CANONICAL_ROMAN_VARIANTS = new Map<string, string>();
for (const [variant, urduWord] of Object.entries(ROMAN_VARIANTS)) {
  const canonical = WORD_DICTIONARY[urduWord]?.toLowerCase();
  const variantLower = variant.toLowerCase();
  if (!canonical || variantLower.length < 3 || variantLower === canonical) continue;

  const canonicalWordsForVariant = CANONICAL_ROMAN_WORDS.get(variantLower);
  if (
    canonicalWordsForVariant &&
    (!canonicalWordsForVariant.has(urduWord) || canonicalWordsForVariant.size > 1)
  ) {
    continue;
  }
  CANONICAL_ROMAN_VARIANTS.set(variantLower, canonical);
}

function preserveRomanCase(input: string, canonical: string): string {
  if (input === input.toUpperCase()) return canonical.toUpperCase();
  if (input[0] === input[0]?.toUpperCase() && input.slice(1) === input.slice(1).toLowerCase()) {
    return canonical[0]!.toUpperCase() + canonical.slice(1);
  }
  return canonical;
}

/**
 * Canonicalizes known Roman Urdu spelling variants without translating words.
 *
 * Only unambiguous aliases of at least three letters are normalized by default;
 * short spellings are left alone because they commonly overlap with English.
 * Pass `customVariants` to add or override spellings for a known corpus.
 *
 * @example
 * normalizeRomanUrdu("hay, kese ho?") // "hai, kaisay ho?"
 */
export function normalizeRomanUrdu(
  input: string,
  options: NormalizeRomanUrduOptions = {},
): string {
  if (!input) return "";

  let variants: ReadonlyMap<string, string> = CANONICAL_ROMAN_VARIANTS;
  if (options.customVariants) {
    const customized = new Map(CANONICAL_ROMAN_VARIANTS);
    for (const [variant, canonical] of Object.entries(options.customVariants)) {
      customized.set(variant.toLowerCase(), canonical);
    }
    variants = customized;
  }

  return input.replace(/[A-Za-z]+/gu, (word) => {
    const canonical = variants.get(word.toLowerCase());
    return canonical === undefined ? word : preserveRomanCase(word, canonical);
  });
}

const ROMAN_RULES: Array<[RegExp, string]> = [
  [/^kh/u, "کھ"],
  [/^gh/u, "گھ"],
  [/^chh/u, "چھ"],
  [/^ch/u, "چ"],
  [/^sh/u, "ش"],
  [/^th/u, "تھ"],
  [/^ph/u, "پھ"],
  [/^bh/u, "بھ"],
  [/^aa/u, "آ"],
  [/^oo/u, "و"],
  [/^ee/u, "ی"],
  [/^ai/u, "ی"],
  [/^b/u, "ب"],
  [/^p/u, "پ"],
  [/^t/u, "ت"],
  [/^j/u, "ج"],
  [/^d/u, "د"],
  [/^r/u, "ر"],
  [/^z/u, "ز"],
  [/^s/u, "س"],
  [/^f/u, "ف"],
  [/^q/u, "ق"],
  [/^k/u, "ک"],
  [/^g/u, "گ"],
  [/^l/u, "ل"],
  [/^m/u, "م"],
  [/^n/u, "ن"],
  [/^v|^w/u, "و"],
  [/^h/u, "ہ"],
  [/^y/u, "ی"],
  [/^a/u, "ا"],
  [/^e/u, "ی"],
  [/^i/u, "ی"],
  [/^o/u, "و"],
  [/^u/u, "و"],
];

function romanWordToUrdu(word: string): string {
  const lower = word.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ROMAN_DICTIONARY, lower)) {
    return ROMAN_DICTIONARY[lower]!;
  }

  let rest = lower;
  let out = "";
  let position = 0;
  while (rest.length > 0) {
    let matched = false;
    for (const [pattern, replacement] of ROMAN_RULES) {
      const hit = pattern.exec(rest);
      if (!hit) continue;
      // Short vowels are not written inside a word — only word-initially.
      const isShortVowel = /^[aeiou]$/u.test(hit[0]!);
      const skip = isShortVowel && position > 0 && rest.length > 1;
      if (!skip) out += replacement;
      rest = rest.slice(hit[0]!.length);
      position++;
      matched = true;
      break;
    }
    if (!matched) {
      out += rest[0]!;
      rest = rest.slice(1);
      position++;
    }
  }
  return out;
}

/**
 * Roman Urdu -> Urdu script.
 *
 * Uses known dictionary spellings first, then approximate letter rules for
 * unknown words. Roman Urdu has no standard spelling, so ambiguous input and
 * unknown words cannot be converted reliably. Punctuation, whitespace, digits,
 * and non-Latin characters are preserved.
 *
 * @example
 * romanToUrdu("mera naam zaid hai") // "میرا نام زید ہے"
 */
export function romanToUrdu(input: string): string {
  if (!input) return "";
  return input.replace(/[A-Za-z]+/gu, (word) => romanWordToUrdu(word));
}

export interface SlugOptions {
  /** Word separator. Default `"-"`. */
  separator?: string;
  /** Cap the slug length, cutting at a word boundary. */
  maxLength?: number;
  /**
   * Keep Urdu characters instead of transliterating. Produces a percent-encoded
   * but human-readable URL, and avoids the accuracy problem entirely. Default `false`.
   */
  preserveUrdu?: boolean;
}

/**
 * URL slug from an Urdu title.
 *
 * @experimental in transliterating mode, for the reasons in the module note.
 * Pass `preserveUrdu: true` for a lossless slug.
 *
 * @example
 * urduSlug("میرا پہلا مضمون")                      // "mera-pehla-mazmoon"
 * urduSlug("میرا پہلا مضمون", { preserveUrdu: true }) // "میرا-پہلا-مضمون"
 */
export function urduSlug(input: string, options: SlugOptions = {}): string {
  const { separator = "-", maxLength, preserveUrdu = false } = options;
  if (!input) return "";

  const words = splitWords(removeDiacritics(normalizeUrdu(input)));
  const parts = preserveUrdu ? words : words.map(romanizeWord);

  // Built by joining cleaned tokens rather than by regex, so a caller-supplied
  // separator never has to be escaped into a pattern.
  const allowed = preserveUrdu ? /[^\p{L}\p{N}]+/gu : /[^a-z0-9]+/gu;
  let slug = parts
    .map((part) => part.toLowerCase().replace(allowed, " ").trim())
    .flatMap((part) => part.split(/\s+/u))
    .filter((part) => part.length > 0)
    .join(separator);

  if (maxLength && slug.length > maxLength) {
    slug = slug.slice(0, maxLength);
    const lastSeparator = slug.lastIndexOf(separator);
    if (lastSeparator > 0) slug = slug.slice(0, lastSeparator);
  }
  return slug;
}
