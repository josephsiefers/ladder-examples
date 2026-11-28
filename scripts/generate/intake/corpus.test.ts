import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { DOC_TYPES, TITLE_EVIDENCE } from "../../../src/core/documents";
import { coverage, shortfall } from "../coverage";
import { assembleIntake } from "./assemble";
import { INTAKE_CORPUS, INTAKE_COVERAGE, loadCopiedContracts } from "./corpus";
import { readAsIntake } from "./intake.fixtures";
import { loadIntakeLibrary } from "./library";
import { DISGUISES, type IntakePlantSpec } from "./spec";

const { specs, filesOf } = await INTAKE_CORPUS.load({});
const library = await loadIntakeLibrary();
const contracts = await loadCopiedContracts(specs);
const built = await Promise.all(
  specs.map(async (spec) => {
    const intake = assembleIntake(spec, library, contracts);
    return { spec, intake, document: await readAsIntake(intake.documentId, intake.markdown) };
  }),
);

/** Words in a document's paragraphs, headings and title excluded, as an associate reads it. */
const words = (paragraphs: readonly { id?: string; text: string }[]) =>
  paragraphs.filter(({ text }) => !text.startsWith("#")).flatMap(({ text }) => text.split(/\s+/))
    .length;

describe("the committed intake corpus", () => {
  it("builds every document in both splits", () => {
    expect(new Set(specs.map(({ split }) => split))).toEqual(new Set(["dev", "test"]));
    expect(specs.flatMap(filesOf)).toHaveLength(specs.length * 2);
    expect(coverage(specs, INTAKE_COVERAGE).every(({ met }) => met)).toBe(true);
  });

  it("builds at least one document from every library kind", () => {
    const used = new Set(
      specs.flatMap(({ base }) => (base.source === "library" ? [base.kind] : [])),
    );
    expect([...used].toSorted()).toEqual(Object.keys(library.kinds).toSorted());
  });

  it("copies each clean NDA byte for byte from UC1's corpus", async () => {
    const copies = built.flatMap(({ spec: { base, ambiguity }, intake }) =>
      base.source === "nda-copy" && ambiguity === "clean"
        ? [{ contractId: base.contractId, intake }]
        : [],
    );
    expect(copies.length).toBeGreaterThan(0);
    for (const { contractId, intake } of copies) {
      const source = new URL(`../../../data/firm/contracts/${contractId}.md`, import.meta.url);
      expect(intake.markdown).toBe(await readFile(source, "utf8"));
    }
  });

  it("modifies each hybrid NDA copy only by sections added before its signatures", async () => {
    const copies = built.flatMap(({ spec: { base, ambiguity }, intake }) =>
      base.source === "nda-copy" && ambiguity === "hybrid"
        ? [{ contractId: base.contractId, intake }]
        : [],
    );
    expect(copies.length).toBeGreaterThan(0);
    for (const { contractId, intake } of copies) {
      const source = await readFile(
        new URL(`../../../data/firm/contracts/${contractId}.md`, import.meta.url),
        "utf8",
      );
      const signatures = source.lastIndexOf("\n## ") + 1;
      expect(intake.markdown).not.toBe(source);
      expect(intake.markdown.startsWith(source.slice(0, signatures))).toBe(true);
      expect(intake.markdown).toMatch(/\n## \d+\. Signatures\n/);
    }
  });

  it("has 30 documents, 18 dev and 12 test, of roughly the spec's mix of types", () => {
    const count = (split: string) => specs.filter((spec) => spec.split === split).length;
    expect([specs.length, count("dev"), count("test")]).toEqual([30, 18, 12]);
    const types = Object.fromEntries(
      DOC_TYPES.map((type) => [type, specs.filter(({ docType }) => docType === type).length]),
    );
    expect(types).toEqual({ nda: 10, msa: 5, dpa: 4, sow: 4, other: 7 });
  });

  it("has at least 6 hybrids, in both splits, on at least 3 base document types", () => {
    const hybrids = specs.filter(({ ambiguity }) => ambiguity === "hybrid");
    expect(hybrids.length).toBeGreaterThanOrEqual(6);
    expect(new Set(hybrids.map(({ split }) => split))).toEqual(new Set(["dev", "test"]));
    const bases = new Set(
      hybrids.map(({ base }) => (base.source === "library" ? base.kind : "nda-copy")),
    );
    const baseTypes = new Set(hybrids.map(({ docType }) => docType));
    expect(bases.size).toBeGreaterThanOrEqual(3);
    expect(baseTypes.size).toBeGreaterThanOrEqual(3);
  });

  it("has at least 4 disguised hybrids, in both splits, using every disguise in both", () => {
    const disguised = specs.filter(({ disguise }) => disguise !== undefined);
    expect(disguised.length).toBeGreaterThanOrEqual(4);
    for (const split of ["dev", "test"] as const) {
      const used = new Set(disguised.filter((spec) => spec.split === split).map((s) => s.disguise));
      expect({ split, used }).toEqual({ split, used: new Set(DISGUISES) });
    }
    for (const { id, ambiguity } of disguised)
      expect({ id, ambiguity }).toEqual({ id, ambiguity: "hybrid" });
  });

  it("gives every hybrid an ingredient of a type other than its gold type", () => {
    for (const { id, docType, ambiguity, ingredients } of specs) {
      if (ambiguity !== "hybrid") continue;
      const types = ingredients.map((name) => library.ingredients[name]?.docType);
      expect({ id, other: types.some((type) => type !== undefined && type !== docType) }).toEqual({
        id,
        other: true,
      });
    }
  });

  it("gives every document the gold type of its base document", () => {
    for (const { spec, intake } of built) {
      const { base } = spec;
      const baseType = base.source === "library" ? library.kinds[base.kind]?.docType : "nda";
      expect({ id: spec.id, gold: intake.goldCase.gold.docType }).toEqual({
        id: spec.id,
        gold: baseType,
      });
    }
  });

  it("gives no clean document an ingredient, and labels it clean", () => {
    for (const { spec, intake } of built.filter((entry) => entry.spec.ambiguity === "clean")) {
      expect({ id: spec.id, ingredients: spec.ingredients }).toEqual({
        id: spec.id,
        ingredients: [],
      });
      expect(intake.goldCase.gold.ambiguity).toBe("clean");
    }
  });

  it("never cites a misleading title, which names a type other than the document's", () => {
    for (const { spec, intake } of built) {
      if (spec.disguise !== "misleading-title") continue;
      expect({ id: spec.id, evidence: intake.goldCase.evidence.docType }).not.toEqual({
        id: spec.id,
        evidence: expect.arrayContaining([TITLE_EVIDENCE]),
      });
    }
  });

  it("puts each ingredient-first hybrid's ingredients before its opening", () => {
    for (const { spec, document, intake } of built) {
      if (spec.disguise !== "ingredient-first") continue;
      const [, firstCited] = intake.goldCase.evidence.docType;
      expect({ id: spec.id, first: document.paragraphs.find(({ id }) => id)?.id }).not.toEqual({
        id: spec.id,
        first: firstCited,
      });
      expect(firstCited).not.toMatch(/^1\./);
    }
  });

  it("gives each dominant-ingredient hybrid more ingredient words than base document words", async () => {
    // The same seed builds the same base document clean, so the hybrid's extra words are its ingredients'.
    for (const { spec, document } of built) {
      if (spec.disguise !== "dominant-ingredient") continue;
      const bare = { ...spec, ambiguity: "clean" as const, ingredients: [], disguise: undefined };
      const { markdown } = assembleIntake(bare, library, contracts);
      const base = words((await readAsIntake(spec.id, markdown)).paragraphs);
      const ingredient = words(document.paragraphs) - base;
      expect({ id: spec.id, dominant: ingredient > base }).toEqual({ id: spec.id, dominant: true });
    }
  });

  it("cites the title only where the title names the document's type", () => {
    // The title establishes primary purpose only when it names the type, e.g. "Statement of Work".
    const names: Record<Exclude<(typeof DOC_TYPES)[number], "other">, RegExp> = {
      nda: /confidential|non-disclosure/i,
      msa: /master|framework/i,
      dpa: /data (processing|protection)/i,
      sow: /statement of work/i,
    };
    for (const { intake, document } of built) {
      const { docType } = intake.goldCase.gold;
      if (!intake.goldCase.evidence.docType.includes(TITLE_EVIDENCE)) continue;
      const named = Object.entries(names).filter(([, name]) => name.test(document.title));
      const expected = docType === "other" ? [] : [docType];
      expect({ title: document.title, named: named.map(([type]) => type) }).toEqual({
        title: document.title,
        named: expected,
      });
    }
  });

  it("cites, as evidence, the title unless it misleads, and only paragraph IDs its document has", () => {
    for (const { spec, intake, document } of built) {
      const cited = intake.goldCase.evidence.docType;
      const ids = cited.filter((id) => id !== TITLE_EVIDENCE);
      const known = document.paragraphs.flatMap(({ id }) => (id === undefined ? [] : [id]));
      const titled = spec.disguise === "misleading-title" ? ids : [TITLE_EVIDENCE, ...ids];
      expect(cited).toEqual(titled);
      expect(ids.length).toBeGreaterThan(0);
      expect(known).toEqual(expect.arrayContaining(ids));
    }
  });

  it("assembles each library document to 1–2 pages, or a dominant-ingredient one to 3", () => {
    // A dominant ingredient outweighs a 1–2 page base, so it may run to an NDA copy's length.
    for (const { spec, document } of built.filter(
      (entry) => entry.spec.base.source === "library",
    )) {
      const count = words(document.paragraphs);
      const most = spec.disguise === "dominant-ingredient" ? 1_350 : 900;
      expect({ id: spec.id, inRange: count >= 400 && count <= most }).toEqual({
        id: spec.id,
        inRange: true,
      });
    }
  });

  it("leaves out a contract to copy that UC1's corpus does not have", async () => {
    const missing = { ...specs[0], base: { source: "nda-copy", contractId: "nda-missing" } };
    expect(await loadCopiedContracts([missing as IntakePlantSpec])).toEqual(new Map());
  });

  it("gives no document an ID that names a document type", () => {
    for (const { id } of specs) {
      for (const type of DOC_TYPES) expect(id).not.toContain(type);
    }
  });
});

/** Every error the coverage gate gives the corpus: its shortfall, then its own checks. */
const gate = (changed: readonly IntakePlantSpec[]) => [
  shortfall(coverage(changed, INTAKE_COVERAGE), INTAKE_COVERAGE.minimums),
  ...(INTAKE_CORPUS.gate?.(changed) ?? []),
];
/** The spec made clean. */
const clean = (spec: IntakePlantSpec): IntakePlantSpec => ({
  ...spec,
  ambiguity: "clean",
  ingredients: [],
});

describe("the intake corpus's coverage gate", () => {
  it("passes the committed corpus", () => {
    expect(gate(specs)).toEqual([undefined]);
  });

  it("refuses a corpus of the wrong total size", () => {
    expect(gate(specs.slice(1))).toContain(
      "error: the intake corpus has 29 documents (17 dev, 12 test); it needs 30 (18 dev, 12 test). Add, remove or move plant specs.",
    );
  });

  it("refuses a corpus of the right size whose splits are the wrong sizes", () => {
    const moved = specs.map((spec, at) =>
      at === specs.findIndex(({ split }) => split === "dev")
        ? { ...spec, split: "test" as const }
        : spec,
    );
    expect(gate(moved)).toContain(
      "error: the intake corpus has 30 documents (17 dev, 13 test); it needs 30 (18 dev, 12 test). Add, remove or move plant specs.",
    );
  });

  it("refuses fewer than 6 hybrids", () => {
    const hybrids = specs.filter(({ ambiguity }) => ambiguity === "hybrid");
    const fewer = specs.map((spec) => (hybrids.slice(5).includes(spec) ? clean(spec) : spec));
    expect(gate(fewer)).toEqual([
      undefined,
      "error: the intake corpus has 5 hybrid documents; it needs at least 6. Add ingredients to a clean plant spec.",
    ]);
  });

  it("refuses a split with no hybrids", () => {
    const noTestHybrids = specs.map((spec) => (spec.split === "test" ? clean(spec) : spec));
    expect(gate(noTestHybrids)[0]).toBe(
      "error: coverage minimums not met (1 in dev, 1 in test) for 1 plant(s): hybrid in test; add or change plant specs.",
    );
  });

  it("refuses fewer than 4 disguised hybrids", () => {
    const disguised = specs.filter(({ disguise }) => disguise !== undefined);
    const fewer = specs.map((spec) =>
      disguised.slice(3).includes(spec) ? { ...spec, disguise: undefined } : spec,
    );
    expect(INTAKE_CORPUS.gate?.(fewer)).toEqual([
      "error: the intake corpus has 3 disguised hybrids; it needs at least 4. Give a hybrid plant spec a disguise.",
    ]);
  });

  it("refuses a split missing a disguise", () => {
    const noTestTitle = specs.map((spec) =>
      spec.split === "test" && spec.disguise === "misleading-title"
        ? { ...spec, disguise: undefined }
        : spec,
    );
    expect(gate(noTestTitle)[0]).toBe(
      "error: coverage minimums not met (1 in dev, 1 in test) for 1 plant(s): disguised: misleading-title in test; add or change plant specs.",
    );
  });

  it("refuses a split missing a document type", () => {
    const noTestSow = specs.map((spec) =>
      spec.split === "test" && spec.docType === "sow" ? { ...spec, split: "dev" as const } : spec,
    );
    expect(gate(noTestSow)[0]).toBe(
      "error: coverage minimums not met (1 in dev, 1 in test) for 1 plant(s): sow in test; add or change plant specs.",
    );
  });
});
