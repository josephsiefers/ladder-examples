/**
 * The 15 NDA clause types the UC3 playbook takes a position on, one playbook file each. Defined
 * once here for the use case and the generator. The order is fixed: the generator's seeded
 * shuffle reads it, so reordering changes every generated NDA.
 */
export const CLAUSE_TYPES = [
  "confidential-information",
  "exclusions",
  "permitted-purpose",
  "representatives",
  "compelled-disclosure",
  "standard-of-care",
  "term-and-survival",
  "return-or-destruction",
  "no-licence",
  "no-warranty",
  "remedies",
  "indemnity",
  "limitation-of-liability",
  "non-solicitation",
  "governing-law-and-jurisdiction",
] as const;

export type ClauseType = (typeof CLAUSE_TYPES)[number];
