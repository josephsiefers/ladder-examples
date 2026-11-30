import { CLAUSE_TYPES } from "../../core/documents";
import { formatCallSummary } from "../../core/llm";
import type { ReviewResult } from "./review";

/** Wide enough for the longest clause-type ID, plus two spaces. */
const COLUMN = Math.max(...CLAUSE_TYPES.map((type) => type.length)) + 2;

const row = (label: string, value: string) => `  ${label.padEnd(COLUMN)}${value}`;

/**
 * The review as the CLI prints it, one line per entry: the clause map (each clause type with its
 * paragraph IDs), the missing gate's verdicts, then one summary line per LLM call.
 */
export function renderReview({ contractId, clauseMap, missing, calls }: ReviewResult): string[] {
  return [
    `Clause map of ${contractId}`,
    ...CLAUSE_TYPES.map((type) => row(type, clauseMap[type].join(", ") || "(none)")),
    "",
    "Missing gate",
    ...(missing.length === 0
      ? ["  (no clause type without paragraphs)"]
      : missing.map(({ clauseType, verdict }) =>
          row(clauseType, verdict === "missing" ? "missing (required)" : "acceptable (optional)"),
        )),
    "",
    ...calls.map(({ step, stats }) => `${step} · ${formatCallSummary(stats)}`),
  ];
}
