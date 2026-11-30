import { describe, expect, it } from "vitest";
import { wordDiff } from "./index";

describe("wordDiff", () => {
  it("finds no change in identical text", () => {
    expect(
      wordDiff("The Recipient shall not disclose.", "The Recipient shall not disclose."),
    ).toEqual({
      ops: [{ op: "equal", text: "The Recipient shall not disclose." }],
      changedWords: 0,
    });
  });

  it("counts each inserted word", () => {
    expect(wordDiff("shall disclose", "shall not ever disclose")).toEqual({
      ops: [
        { op: "equal", text: "shall " },
        { op: "insert", text: "not ever " },
        { op: "equal", text: "disclose" },
      ],
      changedWords: 2,
    });
  });

  it("counts each deleted word", () => {
    expect(wordDiff("shall not disclose", "shall disclose")).toEqual({
      ops: [
        { op: "equal", text: "shall " },
        { op: "delete", text: "not " },
        { op: "equal", text: "disclose" },
      ],
      changedWords: 1,
    });
  });

  it("counts a replacement as its deletions plus its insertions", () => {
    expect(wordDiff("for two years", "for five calendar years")).toEqual({
      ops: [
        { op: "equal", text: "for " },
        { op: "delete", text: "two" },
        { op: "insert", text: "five calendar" },
        { op: "equal", text: " years" },
      ],
      changedWords: 3,
    });
  });

  it("counts every word when the texts share none", () => {
    expect(wordDiff("", "three new words").changedWords).toBe(3);
    expect(wordDiff("two old", "").changedWords).toBe(2);
  });

  it("counts no words for a whitespace-only change", () => {
    expect(wordDiff("shall  disclose", "shall disclose").changedWords).toBe(0);
  });
});
