import { describe, expect, it } from "vitest";
import { CLAUSE_TYPES } from "./index";

describe("CLAUSE_TYPES", () => {
  it("lists the playbook's 15 NDA clause types once each, without the general boilerplate", () => {
    expect(CLAUSE_TYPES).toHaveLength(15);
    expect(new Set(CLAUSE_TYPES).size).toBe(15);
    expect(CLAUSE_TYPES).not.toContain("general");
  });

  it("keeps the order the generator's seeded shuffle depends on", () => {
    expect(CLAUSE_TYPES).toEqual([
      "confidential-information",
      "exclusions",
      "permitted-purpose",
      "representatives",
      "compelled-disclosure",
      "standard-of-care",
      "term-and-survival",
      "return-or-destruction",
      "no-licence",
      "no-warranty",
      "remedies",
      "indemnity",
      "limitation-of-liability",
      "non-solicitation",
      "governing-law-and-jurisdiction",
    ]);
  });
});
