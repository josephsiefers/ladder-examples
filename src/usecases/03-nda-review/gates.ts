import { CLAUSE_TYPES, type ClauseType, type Contract, type Playbook } from "../../core/documents";
import { type CallStats, InvalidOutputError } from "../../core/llm";
import { CLAUSE_MAP_SCHEMA_NAME, type ClauseMap } from "./schema";

/**
 * The ID gate: every paragraph ID in the clause map must be in the contract. An unknown ID is a
 * schema error, thrown as `InvalidOutputError` naming each unknown ID under its type, so the
 * chain stops there and an eval still counts the call.
 */
export function checkParagraphIds(
  clauseMap: ClauseMap,
  contract: Contract,
  stats: CallStats,
): void {
  const known = new Set(
    contract.sections.flatMap(({ paragraphs }) => paragraphs.map(({ id }) => id)),
  );
  const unknown = CLAUSE_TYPES.flatMap((type) =>
    clauseMap[type]
      .filter((id) => !known.has(id))
      .map((id) => `${type}: paragraph '${id}' is not in contract '${contract.id}'`),
  );
  if (unknown.length > 0) {
    throw new InvalidOutputError(
      CLAUSE_MAP_SCHEMA_NAME,
      JSON.stringify(clauseMap),
      unknown.join("; "),
      stats,
    );
  }
}

/** A verdict the missing gate decides, for a clause type the clause map gave no paragraphs. */
export interface MissingGateVerdict {
  clauseType: ClauseType;
  /** `missing` for a required type; `acceptable` (no redline entry) for an optional one. */
  verdict: "missing" | "acceptable";
}

/**
 * The missing gate: each clause type with no paragraphs gets `missing` if the playbook requires
 * it, else `acceptable`. Types that have paragraphs get no verdict here. In clause-type order.
 */
export function missingGate(clauseMap: ClauseMap, playbook: Playbook): MissingGateVerdict[] {
  return CLAUSE_TYPES.filter((clauseType) => clauseMap[clauseType].length === 0).map(
    (clauseType) => ({
      clauseType,
      verdict: playbook[clauseType].required ? "missing" : "acceptable",
    }),
  );
}
