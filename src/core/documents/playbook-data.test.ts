import { describe, expect, it } from "vitest";
import { CLAUSE_TYPES } from "./clause-types";
import { createFirmDocuments } from "./firm";

const playbook = await createFirmDocuments().readPlaybook();

/**
 * The defined terms a standard wording may lean on without defining them: the basic ones every
 * firm NDA defines in its opening section. Proper nouns are listed too, as they are capitalised.
 */
const BASIC_TERMS = new Set([
  "Agreement",
  "Confidential Information",
  "Disclosing Party",
  "Purpose",
  "Receiving Party",
  "England",
  "Wales",
]);

/** Runs of capitalised words not at a sentence start, e.g. "Receiving Party". */
const CAPITALISED = /(?<![.:;]\s|^)\b[A-Z][a-z]+(?: [A-Z][a-z]+)*/g;
/** A term defined in the text itself, e.g. `(its "Representatives")`. */
const DEFINED_HERE = /"([A-Z][A-Za-z ]+)"/g;

describe("the firm's NDA playbook", () => {
  it("has an entry for each of the 15 clause types", () => {
    expect(Object.keys(playbook)).toEqual([...CLAUSE_TYPES]);
  });

  it("makes only indemnity and non-solicitation optional", () => {
    const optional = CLAUSE_TYPES.filter((type) => !playbook[type].required);

    expect(optional).toEqual(["indemnity", "non-solicitation"]);
  });

  it("gives every required clause type standard wording to insert", () => {
    const withoutWording = CLAUSE_TYPES.filter(
      (type) => playbook[type].required && (playbook[type].standardWording ?? []).length === 0,
    );

    expect(withoutWording).toEqual([]);
  });

  it("keeps each standard wording self-explanatory: only basic or locally defined terms", () => {
    const undefinedTerms = CLAUSE_TYPES.flatMap((type) => {
      const wording = (playbook[type].standardWording ?? []).join(" ");
      const definedHere = new Set([...wording.matchAll(DEFINED_HERE)].map((match) => match[1]));
      return [...wording.matchAll(CAPITALISED)]
        .map(([term]) => term)
        .filter((term) => !BASIC_TERMS.has(term) && !definedHere.has(term))
        .map((term) => `${type}: ${term}`);
    });

    expect(undefinedTerms).toEqual([]);
  });

  it("writes standard wording for a mutual NDA, never naming one side", () => {
    const oneSided = /\b(?:Discloser|Recipient|Company|Client|Supplier|Customer)\b/;
    const named = CLAUSE_TYPES.filter((type) =>
      (playbook[type].standardWording ?? []).some((paragraph) => oneSided.test(paragraph)),
    );

    expect(named).toEqual([]);
  });

  describe("reads UC1's standard variants as standard", () => {
    it("lets the indemnity cover costs and expenses, and only legal fees beyond reasonable deviate", () => {
      const entry = playbook.indemnity;

      // standard-breach: "all losses, damages, costs and expenses, including reasonable legal fees".
      expect(entry.standardPosition).toContain(
        "costs and expenses, including reasonable legal fees",
      );
      expect(entry.limit).not.toContain("costs beyond reasonable costs");
      expect(entry.limit).toContain("legal fees beyond reasonable legal fees");
    });

    it("lets compelled disclosure follow a request or requirement made by legal process", () => {
      const entry = playbook["compelled-disclosure"];

      // standard-protective-order: "requested or required by legal process", with assistance.
      expect(entry.standardPosition).toContain("requested or required by legal process");
      expect(entry.limit).not.toContain("Disclosure must be limited to what");
      expect(entry.limit).toContain("outside legal process");
    });

    it("lets the prior-possession exclusion be framed as a non-confidential basis", () => {
      // standard-burden: "available to the Receiving Party on a non-confidential basis".
      expect(playbook.exclusions.standardPosition).toContain("on a non-confidential basis");
    });

    it("puts a 12-month non-solicitation in the fallback band only", () => {
      const entry = playbook["non-solicitation"];

      expect(entry.fallbackPosition).toContain("up to 12 months");
      expect(entry.limit).toContain("more than 12 and up to 24 months");
    });
  });

  describe("term & survival", () => {
    const entry = playbook["term-and-survival"];

    it("carries the spec's survival thresholds", () => {
      // The spec's Metadata-driven verdicts: ≥ 36 acceptable, 24–35 fallback, 12–23 deviates.
      expect(entry.thresholds).toEqual({
        minimumMonths: { acceptable: 36, fallback: 24, deviates: 12 },
      });
    });

    it("states the same thresholds in its prose", () => {
      const { acceptable, fallback, deviates } = entry.thresholds.minimumMonths;

      expect(entry.standardPosition).toContain(`at least ${acceptable} months`);
      expect(entry.standardPosition).toContain("indefinitely");
      expect(entry.fallbackPosition).toContain(`${fallback} to ${acceptable - 1} months`);
      expect(entry.limit).toContain(`${deviates} to ${fallback - 1} months`);
      expect(entry.limit).toContain(`shorter than ${deviates} months`);
      expect(entry.limit).toContain("not stated");
    });

    it("inserts the standard survival period, three years", () => {
      expect(entry.standardWording?.join(" ")).toContain("three (3) years");
    });
  });

  describe("governing law", () => {
    const entry = playbook["governing-law-and-jurisdiction"];

    it("carries the spec's governing-law thresholds", () => {
      expect(entry.thresholds).toEqual({
        acceptable: ["England and Wales"],
        fallback: ["New York", "Delaware"],
      });
    });

    it("states the same thresholds in its prose", () => {
      const { acceptable, fallback } = entry.thresholds;

      for (const law of acceptable) {
        expect(entry.standardPosition).toContain(law);
        expect(entry.fallbackPosition).not.toContain(law);
      }
      for (const law of fallback) {
        expect(entry.fallbackPosition).toContain(law);
        expect(entry.standardPosition).not.toContain(law);
      }
      expect(entry.limit).toContain("Any other governing law");
      expect(entry.limit).toContain("not stated");
    });

    it("inserts the standard governing law", () => {
      expect(entry.standardWording?.join(" ")).toContain("the laws of England and Wales");
    });
  });
});
