import { describe, expect, it } from "vitest";
import { assembleIntake } from "./assemble";
import {
  CONTRACTS,
  LIBRARY,
  MSA_SPEC,
  NDA_SOURCE,
  NDA_SPEC,
  readAsIntake,
} from "./intake.fixtures";
import type { IntakePlantSpec } from "./spec";

const assemble = (spec: IntakePlantSpec) => assembleIntake(spec, LIBRARY, CONTRACTS);

/** The spec as a hybrid with these ingredients. */
const hybrid = (spec: IntakePlantSpec, ingredients: string[]): IntakePlantSpec => ({
  ...spec,
  ambiguity: "hybrid",
  ingredients,
});

describe("assembleIntake from a library kind", () => {
  it("writes a title, the opening as section 1, then every section in library order", async () => {
    const { markdown } = assemble(MSA_SPEC);
    const document = await readAsIntake(MSA_SPEC.id, markdown);

    expect(["Master Services Agreement", "Framework Services Agreement"]).toContain(document.title);
    expect(markdown).toContain("## 1. Parties and Background");
    expect(document.paragraphs.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["1.1", "1.2", "2.1", "3.1", "4.1"]),
    );
    const headings = [...markdown.matchAll(/^## \d+\. (.+)$/gm)].map((match) => match[1]);
    expect(headings).toEqual(["Parties and Background", "Services", "Fees", "Term"]);
    expect(document.paragraphs.find(({ id }) => id === "1.1")?.text).toMatch(
      /^Opening [AB] names (Corvane|Fennick)/,
    );
    expect(markdown).not.toMatch(/[{}]/);
  });

  it("gives gold the type, ambiguity, and the title plus the opening as evidence", () => {
    expect(assemble(MSA_SPEC)).toMatchObject({
      documentId: "intake-x1",
      split: "dev",
      goldCase: {
        input: { documentId: "intake-x1" },
        gold: { docType: "msa", ambiguity: "clean" },
        evidence: { docType: ["title", "1.1", "1.2"] },
      },
    });
  });

  it("builds the same document from the same seed, and varies it across seeds", () => {
    expect(assemble(MSA_SPEC).markdown).toBe(assemble(MSA_SPEC).markdown);
    const documents = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => assemble({ ...MSA_SPEC, seed }).markdown),
    );
    expect(documents.size).toBeGreaterThan(1);
  });
});

describe("assembleIntake from a copied NDA", () => {
  it("copies the contract byte for byte", () => {
    expect(assemble(NDA_SPEC).markdown).toBe(NDA_SOURCE);
  });

  it("cites the title, the last paragraph of section 1, and the definition at 2.1", () => {
    expect(assemble(NDA_SPEC).goldCase).toEqual({
      input: { documentId: "intake-x2" },
      gold: { docType: "nda", ambiguity: "clean" },
      evidence: { docType: ["title", "1.2", "2.1"] },
    });
  });
});

describe("assembleIntake refuses", () => {
  it("a spec whose document type is not its base document's type", () => {
    expect(() => assemble({ ...MSA_SPEC, docType: "sow" })).toThrow(
      "intake-x1: its document type is sow, but its base document is a msa.",
    );
    expect(() => assemble({ ...NDA_SPEC, docType: "other" })).toThrow(
      "intake-x2: its document type is other, but its base document is a nda.",
    );
  });

  it("a library kind or contract that does not exist", () => {
    expect(() =>
      assemble({
        ...MSA_SPEC,
        base: { ...MSA_SPEC.base, kind: "charterparty" },
      } as IntakePlantSpec),
    ).toThrow("intake-x1: no kind charterparty in the intake library.");
    expect(() =>
      assemble({ ...NDA_SPEC, base: { source: "nda-copy", contractId: "nda-x" } }),
    ).toThrow("intake-x2: no contract nda-x to copy.");
  });

  it("a contract with no section 2, where UC1 defines confidential information", () => {
    const opening = NDA_SOURCE.slice(0, NDA_SOURCE.indexOf("## 2."));
    const contracts = new Map([["nda-src", opening]]);
    expect(() => assembleIntake(NDA_SPEC, LIBRARY, contracts)).toThrow(
      "intake-x2: contract nda-src has no section 2 to cite.",
    );
  });

  it("a library variant with an unknown placeholder, naming its kind", () => {
    const msa = LIBRARY.kinds.msa;
    if (msa === undefined) throw new Error("the fixture library has an MSA");
    const sections = msa.sections.map((section) => ({
      ...section,
      variants: section.variants.map(() => ["Payable by {{payer}}."]),
    }));
    const library = { ...LIBRARY, kinds: { msa: { ...msa, sections } } };
    expect(() => assembleIntake(MSA_SPEC, library, CONTRACTS)).toThrow(
      "Template 'intake/msa': unknown placeholder {{payer}}.",
    );
  });

  it("an ingredient that is not in the intake library", () => {
    expect(() =>
      assemble({ ...MSA_SPEC, ambiguity: "hybrid", ingredients: ["secrecy", "dpa-schedule"] }),
    ).toThrow("intake-x1: no ingredient dpa-schedule in the intake library.");
  });

  it("a hybrid whose every ingredient is of its own document type", () => {
    const ndaSecrecy = hybrid(NDA_SPEC, ["secrecy"]);
    expect(() => assemble(ndaSecrecy)).toThrow(
      "intake-x2: a hybrid needs an ingredient of a type other than nda, but every ingredient is a nda.",
    );
  });

  it("an ingredient with a placeholder on a copied NDA, which has no parties to fill it", () => {
    const spec = hybrid(NDA_SPEC, ["no-poaching", "secrecy"]);
    expect(() => assemble(spec)).toThrow(
      /^Template 'intake\/secrecy': unknown placeholder \{\{(first|second)Short\}\}\.$/,
    );
  });
});

describe("assembleIntake with hybrid ingredients", () => {
  const HYBRID_MSA: IntakePlantSpec = {
    ...MSA_SPEC,
    ambiguity: "hybrid",
    ingredients: ["data-schedule", "secrecy"],
  };

  it("puts a section before the closing section and a schedule after every section", () => {
    const headings = [...assemble(HYBRID_MSA).markdown.matchAll(/^## (\d+\. .+)$/gm)].map(
      (match) => match[1],
    );
    expect(headings).toEqual([
      "1. Parties and Background",
      "2. Services",
      "3. Fees",
      "4. Confidentiality",
      "5. Term",
      "6. Schedule: Data Processing",
    ]);
  });

  it("fills the ingredient's placeholders with the base document's parties", async () => {
    const { markdown } = assemble(HYBRID_MSA);
    const document = await readAsIntake(HYBRID_MSA.id, markdown);
    expect(document.paragraphs.find(({ id }) => id === "4.1")?.text).toMatch(
      /^Secrecy [AB] binds (Corvane|Fennick)\.$/,
    );
    expect(markdown).not.toMatch(/[{}]/);
  });

  it("leaves the base document's sections as its clean build has them", () => {
    const clean = assemble(MSA_SPEC).markdown;
    const built = assemble(HYBRID_MSA).markdown;
    expect(built.startsWith(clean.slice(0, clean.indexOf("## 4.")))).toBe(true);
    expect(built).toContain(clean.slice(clean.indexOf("## 4.")).replaceAll("4.", "5."));
  });

  it("keeps the gold type and evidence of the base document, marked hybrid", () => {
    expect(assemble(HYBRID_MSA).goldCase).toEqual({
      input: { documentId: "intake-x1" },
      gold: { docType: "msa", ambiguity: "hybrid" },
      evidence: { docType: ["title", "1.1", "1.2"] },
    });
  });

  it("inserts a section into a copied NDA before its last section, renumbering only that", () => {
    const spec = hybrid(NDA_SPEC, ["no-poaching"]);
    const { markdown, goldCase } = assemble(spec);
    const insert = markdown.indexOf("## 3. No Poaching");
    expect(markdown.slice(0, insert)).toBe(NDA_SOURCE.slice(0, NDA_SOURCE.indexOf("## 3.")));
    expect(markdown.slice(insert)).toMatch(
      /^## 3\. No Poaching\n\n3\.1 Poaching [AB]\.\n\n## 4\. Signatures\n\n4\.1 Signed by both parties\.\n$/,
    );
    expect(goldCase.gold).toEqual({ docType: "nda", ambiguity: "hybrid" });
    expect(goldCase.evidence.docType).toEqual(["title", "1.2", "2.1"]);
  });

  it("appends a schedule to a copied NDA after its last section", () => {
    const ingredients = ["no-poaching", "data-schedule"];
    const spec = hybrid(NDA_SPEC, ingredients);
    expect(assemble(spec).markdown).toMatch(
      /\n## 4\. Signatures\n\n4\.1 Signed by both parties\.\n\n## 5\. Schedule: Data Processing\n\n5\.1 Schedule [AB]\.\n$/,
    );
  });
});

/** The MSA spec as a hybrid with these ingredients, under this disguise. */
const disguised = (
  disguise: NonNullable<IntakePlantSpec["disguise"]>,
  ingredients: string[],
): IntakePlantSpec => ({ ...hybrid(MSA_SPEC, ingredients), disguise });

/** Each section heading of a document, with its number. */
const headings = (markdown: string) =>
  [...markdown.matchAll(/^## (\d+\. .+)$/gm)].map((match) => match[1]);

/** A document after its title line. */
const body = (text: string) => text.slice(text.indexOf("\n"));

describe("assembleIntake with a disguise", () => {
  it("gives a misleading title a title from another type, and leaves the title out of evidence", async () => {
    const spec = disguised("misleading-title", ["secrecy"]);
    const { markdown, goldCase } = assemble(spec);
    const document = await readAsIntake(spec.id, markdown);
    expect(["Data Processing Terms", "Data Protection Terms"]).toContain(document.title);
    expect(goldCase).toEqual({
      input: { documentId: "intake-x1" },
      gold: { docType: "msa", ambiguity: "hybrid" },
      evidence: { docType: ["1.1", "1.2"] },
    });
    expect(body(markdown)).toBe(body(assemble(hybrid(MSA_SPEC, ["secrecy"])).markdown));
  });

  it("puts every ingredient first, in spec order, before the opening, and cites the opening where it moved", () => {
    const spec = disguised("ingredient-first", ["data-schedule", "secrecy"]);
    const { markdown, goldCase } = assemble(spec);
    expect(headings(markdown)).toEqual([
      "1. Schedule: Data Processing",
      "2. Confidentiality",
      "3. Parties and Background",
      "4. Services",
      "5. Fees",
      "6. Term",
    ]);
    expect(markdown).toMatch(/\n3\.1 Opening [AB] names/);
    expect(goldCase.evidence.docType).toEqual(["title", "3.1", "3.2"]);
  });

  it("builds a dominant ingredient where the hybrid has it, when it outweighs the base document", () => {
    const spec = disguised("dominant-ingredient", ["long-secrecy"]);
    const { markdown, goldCase } = assemble(spec);
    expect(headings(markdown)).toEqual([
      "1. Parties and Background",
      "2. Services",
      "3. Fees",
      "4. Confidential Information",
      "5. Term",
    ]);
    expect(goldCase.evidence.docType).toEqual(["title", "1.1", "1.2"]);
  });

  it("refuses a dominant ingredient that does not outweigh the base document", () => {
    expect(() => assemble(disguised("dominant-ingredient", ["secrecy"]))).toThrow(
      /^intake-x1: its ingredients of other types have \d+ words, no more than its base document's \d+; a dominant ingredient must outweigh the base document\.$/,
    );
  });

  it("refuses a misleading title on a kind that has none", () => {
    const kind = LIBRARY.kinds.msa;
    if (kind === undefined) throw new Error("the fixture library has an msa kind");
    const { misleadingTitles: _, ...msa } = kind;
    const library = { ...LIBRARY, kinds: { msa } };
    expect(() =>
      assembleIntake(disguised("misleading-title", ["secrecy"]), library, CONTRACTS),
    ).toThrow("intake-x1: kind msa has no misleading titles.");
  });

  it("refuses a disguise on a copied NDA, which is copied as UC1 wrote it", () => {
    const spec = { ...hybrid(NDA_SPEC, ["no-poaching"]), disguise: "ingredient-first" as const };
    expect(() => assemble(spec)).toThrow(
      "intake-x2: a copied NDA cannot be disguised; build the disguised hybrid from a library kind.",
    );
  });
});
