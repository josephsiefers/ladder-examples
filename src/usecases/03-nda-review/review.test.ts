import { describe, expect, it } from "vitest";
import { CLAUSE_TYPES, type ClauseType } from "../../core/documents";
import { createFakeLlm, InvalidOutputError } from "../../core/llm";
import { reviewContract } from "./review";
import { createFakeReviewDocuments } from "./review.fixtures";

/** A clause-map reply: no paragraphs for any type except those given. */
function clauseMapReply(paragraphs: Partial<Record<ClauseType, string[]>>) {
  return Object.fromEntries(CLAUSE_TYPES.map((type) => [type, paragraphs[type] ?? []]));
}

/** Every required type has a paragraph, except return-or-destruction. */
const TYPICAL_MAP = clauseMapReply({
  "confidential-information": ["1.2"],
  exclusions: ["1.2"],
  "permitted-purpose": ["1.2"],
  representatives: ["1.2"],
  "compelled-disclosure": ["1.2"],
  "standard-of-care": ["1.2"],
  "term-and-survival": ["1.2"],
  "no-licence": ["1.2"],
  "no-warranty": ["1.2"],
  remedies: ["1.2"],
  indemnity: ["2.2"],
  "limitation-of-liability": ["1.2"],
  "governing-law-and-jurisdiction": ["1.2"],
});

function review(reply: unknown) {
  const llm = createFakeLlm(() => reply, {
    usage: { inputTokens: 3000, outputTokens: 400 },
    latencyMs: 1500,
  });
  const result = reviewContract("nda-short", { llm, documents: createFakeReviewDocuments() });
  return { llm, result };
}

describe("reviewContract: the clause map", () => {
  it("gives each clause type its paragraphs, one paragraph under several types and some under none", async () => {
    const { result } = review(TYPICAL_MAP);

    const { clauseMap } = await result;

    expect(clauseMap["confidential-information"]).toEqual(["1.2"]);
    expect(clauseMap.exclusions).toEqual(["1.2"]);
    expect(clauseMap.indemnity).toEqual(["2.2"]);
    const mapped = new Set(Object.values(clauseMap).flat());
    expect(mapped.has("1.1")).toBe(false);
    expect(mapped.has("2.1")).toBe(false);
  });
});

describe("reviewContract: the clause-map call", () => {
  it("shows the model every paragraph, section 1 included, with its ID", async () => {
    const { llm, result } = review(TYPICAL_MAP);
    await result;

    expect(llm.calls).toHaveLength(1);
    const [call] = llm.calls;
    expect(call?.model).toBe("claude-haiku-5-5");
    expect(call?.schemaName).toBe("nda-clause-map");
    for (const paragraph of [
      "[1.1] This Agreement is made between Alder Ltd and Birch Ltd.",
      '[1.2] "Confidential Information" means all information disclosed by one party to the other.',
      "[2.1] No failure to exercise a right is a waiver of it.",
      "[2.2] The Receiving Party shall indemnify the Disclosing Party for all losses.",
    ]) {
      expect(call?.prompt).toContain(paragraph);
    }
  });

  it("names every clause type in the instructions", async () => {
    const { llm, result } = review(TYPICAL_MAP);
    await result;

    for (const type of CLAUSE_TYPES) expect(llm.calls[0]?.system).toContain(`\n${type}\n`);
  });

  it("reports the call's cost under its step", async () => {
    const { result } = review(TYPICAL_MAP);

    expect((await result).calls).toEqual([
      {
        step: "clause map",
        stats: {
          model: "claude-haiku-5-5",
          usage: { inputTokens: 3000, outputTokens: 400 },
          latencyMs: 1500,
          cached: false,
        },
      },
    ]);
  });
});

describe("reviewContract: the ID gate", () => {
  it("stops the chain on a paragraph ID that isn't in the contract, naming it", async () => {
    const { result } = review({ ...TYPICAL_MAP, indemnity: ["2.2", "9.9"] });

    const error = await result.catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(InvalidOutputError);
    expect((error as Error).message).toMatch(
      /^Model output does not match schema 'nda-clause-map': indemnity: paragraph '9\.9' is not in contract 'nda-short'\./,
    );
  });

  it("keeps the failed call's cost on the error", async () => {
    const { result } = review({ ...TYPICAL_MAP, exclusions: ["3.1"] });

    const error = (await result.catch((caught: unknown) => caught)) as InvalidOutputError;

    expect(error.stats.usage).toEqual({ inputTokens: 3000, outputTokens: 400 });
  });

  it("names every unknown ID, under each type", async () => {
    const { result } = review({ ...TYPICAL_MAP, exclusions: ["3.1"], remedies: ["1.2", "4"] });

    await expect(result).rejects.toThrow(
      "exclusions: paragraph '3.1' is not in contract 'nda-short'; remedies: paragraph '4' is not in contract 'nda-short'.",
    );
  });
});

describe("reviewContract: the missing gate", () => {
  it("marks a required type with no paragraphs missing, and an optional one acceptable", async () => {
    const { result } = review(TYPICAL_MAP);

    // The playbook makes return-or-destruction required, and non-solicitation optional.
    expect((await result).missing).toEqual([
      { clauseType: "return-or-destruction", verdict: "missing" },
      { clauseType: "non-solicitation", verdict: "acceptable" },
    ]);
  });

  it("gives no verdict to a type that has paragraphs", async () => {
    const { result } = review({
      ...TYPICAL_MAP,
      "return-or-destruction": ["2.1"],
      "non-solicitation": ["2.1"],
    });

    expect((await result).missing).toEqual([]);
  });

  it("marks the optional indemnity acceptable when absent, and every empty required type missing", async () => {
    const { result } = review(clauseMapReply({ "confidential-information": ["1.2"] }));

    const { missing } = await result;

    expect(missing).toContainEqual({ clauseType: "indemnity", verdict: "acceptable" });
    expect(missing).toContainEqual({ clauseType: "limitation-of-liability", verdict: "missing" });
    expect(missing.filter(({ verdict }) => verdict === "missing")).toHaveLength(12);
    expect(missing.map(({ clauseType }) => clauseType)).not.toContain("confidential-information");
  });
});
