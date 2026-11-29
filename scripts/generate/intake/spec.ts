import { z } from "zod";
import { AMBIGUITIES, type Ambiguity, DOC_TYPES, type DocType } from "../../../src/core/documents";

const party = z.object({
  /** The legal entity. */
  name: z.string().min(1),
  /** The defined short name, e.g. "Corvane". */
  short: z.string().min(1),
});

/**
 * How a disguised hybrid obscures its primary purpose. A generator property, not an ambiguity:
 * - `dominant-ingredient`: its ingredients of other types outweigh the base document by length;
 * - `ingredient-first`: its ingredients come first, before the opening states its primary purpose;
 * - `misleading-title`: its title points to another type, e.g. a DPA titled "Data Sharing Agreement".
 */
export const DISGUISES = ["dominant-ingredient", "ingredient-first", "misleading-title"] as const;

export type Disguise = (typeof DISGUISES)[number];

/**
 * One generated intake document: its split and seed, its answer key (document type and
 * ambiguity), the base document it starts from, the hybrid ingredients added to it, and
 * the disguise, if any, that makes it a disguised hybrid.
 */
export const intakePlantSpecSchema = z
  .object({
    /** Never names the document type: the triage prompt includes the ID. */
    id: z.string().regex(/^[a-z0-9-]+$/),
    split: z.enum(["dev", "test"]),
    /** Seeds the choice of title, opening and section variants. */
    seed: z.number().int().nonnegative(),
    docType: z.enum(DOC_TYPES),
    ambiguity: z.enum(AMBIGUITIES),
    /** Where the base document comes from. */
    base: z.discriminatedUnion("source", [
      /** A UC1 NDA from the firm's contracts, copied byte for byte. */
      z.object({ source: z.literal("nda-copy"), contractId: z.string().min(1) }),
      /** A short document assembled from one kind in the intake library, e.g. `msa`. */
      z.object({
        source: z.literal("library"),
        kind: z.string().min(1),
        parties: z.tuple([party, party]),
      }),
    ]),
    /** Hybrid ingredients from the intake library, in the order they are added. */
    ingredients: z.array(z.string().min(1)),
    /** Makes a hybrid a disguised hybrid. Gold ambiguity stays `hybrid`. */
    disguise: z.enum(DISGUISES).optional(),
  })
  .superRefine((spec, context) => {
    if (spec.ingredients.length > 0 !== (spec.ambiguity === "hybrid")) {
      context.addIssue({
        code: "custom",
        path: ["ingredients"],
        message: "a hybrid document needs ingredients, and a clean one has none",
      });
    }
    if (spec.disguise !== undefined && spec.ambiguity !== "hybrid") {
      context.addIssue({
        code: "custom",
        path: ["disguise"],
        message: "only a hybrid document can be disguised",
      });
    }
  });

export type IntakePlantSpec = z.infer<typeof intakePlantSpecSchema>;

/** A gold case file, as `data/evals/triage/<split>/<id>.json` holds it. */
export interface IntakeGoldCase {
  input: { documentId: string };
  gold: { docType: DocType; ambiguity: Ambiguity };
  /**
   * The paragraph IDs that establish primary purpose, after the title marker unless the title is
   * misleading.
   */
  evidence: { docType: string[] };
}
