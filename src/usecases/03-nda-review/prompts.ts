/** UC3 prompt text. Excluded from mutation testing: mutating prose yields meaningless survivors. */

import type { ClauseType } from "../../core/documents";

/** What each clause type is about, by substance. The prompt lists them in this order. */
const CLAUSE_TYPE_DESCRIPTIONS: Record<ClauseType, string> = {
  "confidential-information":
    "Defines what counts as Confidential Information (the definition itself, wherever it appears, including in section 1).",
  exclusions:
    "Information the confidentiality obligations do not cover: public information, information already held, received from a third party, or independently developed.",
  "permitted-purpose":
    "Limits what the Receiving Party may use the Confidential Information for (the Purpose). A paragraph that only names the Purpose as background is not this type; one that restricts use to the Purpose is.",
  representatives:
    "Who the Receiving Party may pass Confidential Information on to (employees, advisers, affiliates and so on), on what conditions, and its responsibility for them.",
  "compelled-disclosure":
    "Disclosure required by law, regulation, a court, a regulator or legal process, and the notice or assistance owed when it happens.",
  "standard-of-care":
    "How carefully the Receiving Party must keep the information confidential and secure: the duty of confidence, the degree of care, security measures, notifying unauthorised disclosure.",
  "term-and-survival":
    "How long the agreement runs, how it ends, and how long the confidentiality obligations survive after it ends.",
  "return-or-destruction":
    "Returning, destroying or deleting Confidential Information (and copies) when asked or when the agreement ends, and any copies that may be kept.",
  "no-licence":
    "The Disclosing Party keeps its rights in the information; no licence or other intellectual property right is granted.",
  "no-warranty":
    "No representation or warranty about the information's accuracy or completeness, and no liability for its use.",
  remedies:
    "Remedies for breach: injunctions or other equitable relief, specific performance, and remedies being cumulative.",
  indemnity:
    "One party indemnifies, holds harmless or reimburses the other for losses, costs or claims arising from a breach or from the information's use, whatever the heading.",
  "limitation-of-liability":
    "Caps, limits or excludes a party's liability (amounts, types of loss, carve-outs such as fraud or death).",
  "non-solicitation":
    "Restricts soliciting, hiring or inducing the other party's employees, staff, customers or suppliers.",
  "governing-law-and-jurisdiction":
    "Which law governs the agreement, and which courts or forum decide disputes.",
};

const clauseTypeList = Object.entries(CLAUSE_TYPE_DESCRIPTIONS)
  .map(([type, description]) => `${type}\n  ${description}`)
  .join("\n\n");

export const CLAUSE_MAP_SYSTEM_PROMPT = `You are an associate at a law firm, starting the review of a mutual non-disclosure agreement against the firm's NDA playbook. Your first job is the clause map: for each of the playbook's clause types, list the paragraphs of the contract that deal with that type.

Each paragraph of the contract is marked with its ID, e.g. [7.1]. Read every paragraph, including section 1 (Parties and Background): definitions and obligations sometimes sit there.

Decide by SUBSTANCE, not by heading. A clause is often under a heading that does not name it, for example an indemnity inside "Miscellaneous", or a liability cap inside "General". Equally, a heading can promise more than its paragraphs deliver: list a paragraph under a type only if its own text deals with that type.

- One paragraph may deal with several clause types: list it under each of them.
- A paragraph may deal with none of them (party details, signatures, general boilerplate such as waiver, severability, entire agreement or notices): leave it out.
- A clause type the contract does not deal with gets an empty list. Never list a paragraph just to fill a type.
- Use only paragraph IDs that appear in the contract, exactly as written, e.g. "13.2".

Clause types:

${clauseTypeList}`;

export function clauseMapUserPrompt(renderedContract: string): string {
  return `Make the clause map for this contract.\n\n${renderedContract}`;
}
