import {
  type ContractReader,
  type PlaybookReader,
  renderContractForPrompt,
} from "../../core/documents";
import { type CallStats, DEFAULT_MODEL, type Llm, type ModelId } from "../../core/llm";
import { checkParagraphIds, type MissingGateVerdict, missingGate } from "./gates";
import { CLAUSE_MAP_SYSTEM_PROMPT, clauseMapUserPrompt } from "./prompts";
import { CLAUSE_MAP_SCHEMA_NAME, type ClauseMap, clauseMapSchema } from "./schema";

export interface ReviewDeps {
  llm: Llm;
  documents: ContractReader & PlaybookReader;
}

export interface ReviewOptions {
  model?: ModelId;
  /** Which sample of a repeated review this is (the eval run number). */
  sampleIndex?: number;
}

/** One LLM call the chain made, named by its step. */
export interface ReviewCall {
  step: "clause map";
  stats: CallStats;
}

export interface ReviewResult {
  contractId: string;
  clauseMap: ClauseMap;
  /** The missing gate's verdicts: one per clause type with no paragraphs. */
  missing: MissingGateVerdict[];
  /** Every call the chain made, in order. */
  calls: ReviewCall[];
}

/**
 * UC3's chain, up to its code gates: the clause map (one LLM call over every paragraph), the ID
 * gate, then the missing gate. The clause checks come next.
 */
export async function reviewContract(
  contractId: string,
  { llm, documents }: ReviewDeps,
  { model = DEFAULT_MODEL, sampleIndex = 0 }: ReviewOptions = {},
): Promise<ReviewResult> {
  const [contract, playbook] = await Promise.all([
    documents.readContract(contractId),
    documents.readPlaybook(),
  ]);
  const { value: clauseMap, ...stats } = await llm.extract({
    model,
    system: CLAUSE_MAP_SYSTEM_PROMPT,
    prompt: clauseMapUserPrompt(renderContractForPrompt(contract)),
    schema: clauseMapSchema,
    schemaName: CLAUSE_MAP_SCHEMA_NAME,
    sampleIndex,
  });
  checkParagraphIds(clauseMap, contract, stats);
  const missing = missingGate(clauseMap, playbook);
  return { contractId, clauseMap, missing, calls: [{ step: "clause map", stats }] };
}
