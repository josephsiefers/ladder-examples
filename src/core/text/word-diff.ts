import { diffWords } from "diff";

/** One run of text the two sides share (`equal`), or that only the new side (`insert`) or the old side (`delete`) has. */
export interface WordDiffOp {
  op: "equal" | "insert" | "delete";
  text: string;
}

export interface WordDiff {
  ops: WordDiffOp[];
  /** Words inserted plus words deleted; a replaced word counts once each way. */
  changedWords: number;
}

/** The word-level diff from `before` to `after`, with how many words it changes. */
export function wordDiff(before: string, after: string): WordDiff {
  const ops = diffWords(before, after).map(
    ({ added, removed, value }): WordDiffOp => ({
      op: added ? "insert" : removed ? "delete" : "equal",
      text: value,
    }),
  );
  const changedWords = ops
    .filter(({ op }) => op !== "equal")
    .reduce((total, { text }) => total + countWords(text), 0);
  return { ops, changedWords };
}

function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word !== "").length;
}
