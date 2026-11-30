import { z } from "zod";
import { CLAUSE_TYPES, type ClauseType } from "./clause-types";

/** One playbook entry is broken or absent; the message names the entry and what is wrong. */
export class MalformedPlaybookError extends Error {
  override name = "MalformedPlaybookError";

  constructor(
    readonly clauseType: ClauseType,
    reason: string,
  ) {
    super(`Playbook entry '${clauseType}' is invalid: ${reason}.`);
  }
}

const statement = z.string().trim().min(1);

const baseEntry = z.strictObject({
  standardPosition: statement,
  fallbackPosition: statement,
  limit: statement,
  required: z.boolean(),
  /** The paragraphs inserted when a required clause type is missing. */
  standardWording: z.array(statement).min(1).optional(),
});

/**
 * Survival-period thresholds, as the minimum months for each verdict: at least `acceptable` is
 * acceptable, at least `fallback` is fallback, at least `deviates` deviates; anything shorter is
 * beyond limit. An indefinite survival period is acceptable; one that is not stated is beyond limit.
 */
const survivalThresholds = z.strictObject({
  minimumMonths: z
    .strictObject({
      acceptable: z.number().int().positive(),
      fallback: z.number().int().positive(),
      deviates: z.number().int().positive(),
    })
    .refine(({ acceptable, fallback, deviates }) => acceptable > fallback && fallback > deviates, {
      message: "acceptable > fallback > deviates is required",
    }),
});

/**
 * Governing-law thresholds: the laws that are acceptable and those that are fallback, by
 * jurisdiction name (e.g. "England and Wales"). Any other stated law deviates; none stated is
 * beyond limit.
 */
const governingLawThresholds = z
  .strictObject({
    acceptable: z.array(statement).min(1),
    fallback: z.array(statement),
  })
  .refine(({ acceptable, fallback }) => !fallback.some((law) => acceptable.includes(law)), {
    message: "a governing law cannot be both acceptable and fallback",
  });

export type SurvivalThresholds = z.infer<typeof survivalThresholds>;
export type GoverningLawThresholds = z.infer<typeof governingLawThresholds>;

const requireWording = <T extends z.infer<typeof baseEntry>>(schema: z.ZodType<T>) =>
  schema.refine((entry) => !entry.required || entry.standardWording !== undefined, {
    message: "a required clause type needs standard wording",
    path: ["standardWording"],
  });

const plainEntry = requireWording(baseEntry);
const survivalEntry = requireWording(baseEntry.extend({ thresholds: survivalThresholds }));
const governingLawEntry = requireWording(baseEntry.extend({ thresholds: governingLawThresholds }));

/** The firm's position on one clause type of a mutual NDA. */
export type PlaybookEntry = z.infer<typeof plainEntry>;

/** The NDA playbook: one entry per clause type. Two carry the thresholds metadata verdicts use. */
export type Playbook = Record<ClauseType, PlaybookEntry> & {
  "term-and-survival": z.infer<typeof survivalEntry>;
  "governing-law-and-jurisdiction": z.infer<typeof governingLawEntry>;
};

const entrySchema = (clauseType: ClauseType): z.ZodType<PlaybookEntry> => {
  if (clauseType === "term-and-survival") return survivalEntry;
  if (clauseType === "governing-law-and-jurisdiction") return governingLawEntry;
  return plainEntry;
};

/** Parses one entry's JSON file content. `json` is `undefined` when the file does not exist. */
function parseEntry(clauseType: ClauseType, json: string | undefined): PlaybookEntry {
  const malformed = (reason: string) => new MalformedPlaybookError(clauseType, reason);
  if (json === undefined) throw malformed(`file playbook/nda/${clauseType}.json is missing`);
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    throw malformed(`not valid JSON (${(error as Error).message})`);
  }
  const parsed = entrySchema(clauseType).safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw malformed(issues.join("; "));
  }
  return parsed.data;
}

/**
 * Builds the playbook from each clause type's entry file, read by `readEntry` (which gives
 * `undefined` for a missing file). Every entry is validated; the first bad one is reported.
 */
export async function loadPlaybook(
  readEntry: (clauseType: ClauseType) => Promise<string | undefined>,
): Promise<Playbook> {
  const files = await Promise.all(CLAUSE_TYPES.map(readEntry));
  const entries = CLAUSE_TYPES.map((clauseType, index) => [
    clauseType,
    parseEntry(clauseType, files[index]),
  ]);
  return Object.fromEntries(entries) as Playbook;
}
