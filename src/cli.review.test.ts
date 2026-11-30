import { describe, expect, it } from "vitest";
import { type CliDeps, run } from "./cli";
import { CLAUSE_TYPES, createFirmDocuments } from "./core/documents";
import { createEvalStore } from "./core/eval";
import { createFakeLlm, createMemoryCacheStore } from "./core/llm";

/** Plays a model mapping nda-rev-hand-02: the hidden indemnity found, return of information absent. */
const CLAUSE_MAP: Record<string, string[]> = {
  ...Object.fromEntries(CLAUSE_TYPES.map((type) => [type, []])),
  "confidential-information": ["1.2", "2.1"],
  exclusions: ["3.1"],
  "permitted-purpose": ["4.1"],
  representatives: ["5.1"],
  "compelled-disclosure": ["6.1", "6.2"],
  "standard-of-care": ["4.2", "4.3"],
  "term-and-survival": ["12.1", "12.2"],
  "no-licence": ["7.1"],
  "no-warranty": ["8.1", "8.2"],
  remedies: ["9.1", "9.2"],
  indemnity: ["13.2"],
  "limitation-of-liability": ["10.1", "10.2"],
  "governing-law-and-jurisdiction": ["14.1", "14.2"],
};

function fakeDeps(reply: unknown = CLAUSE_MAP) {
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    llm: createFakeLlm(() => reply, {
      usage: { inputTokens: 4321, outputTokens: 456 },
      latencyMs: 2100,
    }),
    llmCache: createMemoryCacheStore(),
    documents: createFirmDocuments(),
    evalStore: createEvalStore(),
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  return { deps, out, err };
}

const argv = (...args: string[]) => ["node", "ladder", ...args];

describe("ladder review", () => {
  it("prints the clause map, the missing gate's verdicts and the call summary", async () => {
    const { deps, out } = fakeDeps();

    expect(await run(argv("review", "nda-rev-hand-02"), deps)).toBe(0);

    expect(out.join("\n")).toBe(
      [
        "Clause map of nda-rev-hand-02",
        "  confidential-information        1.2, 2.1",
        "  exclusions                      3.1",
        "  permitted-purpose               4.1",
        "  representatives                 5.1",
        "  compelled-disclosure            6.1, 6.2",
        "  standard-of-care                4.2, 4.3",
        "  term-and-survival               12.1, 12.2",
        "  return-or-destruction           (none)",
        "  no-licence                      7.1",
        "  no-warranty                     8.1, 8.2",
        "  remedies                        9.1, 9.2",
        "  indemnity                       13.2",
        "  limitation-of-liability         10.1, 10.2",
        "  non-solicitation                (none)",
        "  governing-law-and-jurisdiction  14.1, 14.2",
        "",
        "Missing gate",
        "  return-or-destruction           missing (required)",
        "  non-solicitation                acceptable (optional)",
        "",
        "clause map · model claude-haiku-5-5 · 4,321 input tokens · 456 output tokens · 2.10 s",
      ].join("\n"),
    );
  });

  it("says so when every clause type has paragraphs", async () => {
    const { deps, out } = fakeDeps({
      ...CLAUSE_MAP,
      "return-or-destruction": ["13.1"],
      "non-solicitation": ["11.1"],
    });

    expect(await run(argv("review", "nda-rev-hand-02"), deps)).toBe(0);

    expect(out.join("\n")).toContain("Missing gate\n  (no clause type without paragraphs)\n");
  });

  it("fails with one line naming an unknown paragraph ID", async () => {
    const { deps, out, err } = fakeDeps({ ...CLAUSE_MAP, indemnity: ["13.9"] });

    expect(await run(argv("review", "nda-rev-hand-02"), deps)).toBe(1);

    expect(out).toEqual([]);
    expect(err[0]).toMatch(
      /^error: Model output does not match schema 'nda-clause-map': indemnity: paragraph '13\.9' is not in contract 'nda-rev-hand-02'\./,
    );
  });

  it("replays a recorded review with --replay-only, marking the call cached", async () => {
    const { deps, out } = fakeDeps();
    await run(argv("review", "nda-rev-hand-02"), deps);
    out.length = 0;

    expect(await run(argv("review", "nda-rev-hand-02", "--replay-only"), deps)).toBe(0);

    expect(out.at(-1)).toMatch(/ · cached$/);
  });
});
