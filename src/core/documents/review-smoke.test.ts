import { describe, expect, it } from "vitest";
import { createFirmDocuments } from "./firm";

const firm = createFirmDocuments();

describe("UC3's smoke NDAs", () => {
  it.each([
    ["nda-rev-hand-01", "Mutual Non-Disclosure Agreement", 17],
    ["nda-rev-hand-02", "Mutual Confidentiality Agreement", 15],
  ])("%s parses as a mutual NDA ending in its signatures", async (id, title, sections) => {
    const contract = await firm.readContract(id);

    expect(contract.title).toBe(title);
    expect(contract.sections).toHaveLength(sections);
    expect(contract.sections.at(-1)?.heading).toBe("Signatures");
    expect(contract.sections[0]?.paragraphs.map(({ text }) => text).join(" ")).toMatch(
      /"Disclosing Party" and the "Receiving Party"|"Disclosing Party" is the party/,
    );
  });

  it("hides nda-rev-hand-02's indemnity in Miscellaneous, with no heading of its own", async () => {
    const contract = await firm.readContract("nda-rev-hand-02");
    const miscellaneous = contract.sections.find(({ heading }) => heading === "Miscellaneous");

    expect(contract.sections.map(({ heading }) => heading)).not.toContain("Indemnity");
    expect(miscellaneous?.paragraphs.find(({ id }) => id === "13.2")?.text).toMatch(/^.*harmless/);
  });
});
