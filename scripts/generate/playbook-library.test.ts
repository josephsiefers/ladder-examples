import { describe, expect, it } from "vitest";
import { createFirmDocuments } from "../../src/core/documents";
import { loadLibrary, STANDARD_VARIANT } from "./library";

describe("the clause-variant library against the firm's playbook", () => {
  it("has at least one standard variant for every playbook clause type", async () => {
    const [playbook, library] = await Promise.all([
      createFirmDocuments().readPlaybook(),
      loadLibrary(),
    ]);

    const withoutStandard = Object.keys(playbook).filter(
      (type) =>
        !Object.keys(library.clauses[type as keyof typeof playbook]).some((name) =>
          STANDARD_VARIANT.test(name),
        ),
    );

    expect(Object.keys(playbook)).toHaveLength(15);
    expect(withoutStandard).toEqual([]);
  });
});
