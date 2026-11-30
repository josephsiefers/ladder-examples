import { z } from "zod";
import { CLAUSE_TYPES, type ClauseType } from "../../core/documents";

const paragraphIds = z.array(z.string().min(1));

/**
 * UC3's clause map as the model returns it: for every clause type, the IDs of the paragraphs whose
 * substance is that type. A paragraph may be under several types, or under none.
 */
export const clauseMapSchema = z.strictObject(
  Object.fromEntries(CLAUSE_TYPES.map((type) => [type, paragraphIds])) as Record<
    ClauseType,
    typeof paragraphIds
  >,
);

export type ClauseMap = z.infer<typeof clauseMapSchema>;

export const CLAUSE_MAP_SCHEMA_NAME = "nda-clause-map";
