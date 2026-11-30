import {
  type Contract,
  ContractNotFoundError,
  type ContractReader,
  createFirmDocuments,
  type PlaybookReader,
} from "../../core/documents";

/** A short mutual NDA: its indemnity sits in Miscellaneous, and it has no clause on return of information. */
export const SHORT_NDA: Contract = {
  id: "nda-short",
  title: "Mutual Non-Disclosure Agreement",
  sections: [
    {
      number: 1,
      heading: "Parties and Background",
      paragraphs: [
        { id: "1.1", text: "This Agreement is made between Alder Ltd and Birch Ltd." },
        {
          id: "1.2",
          text: '"Confidential Information" means all information disclosed by one party to the other.',
        },
      ],
    },
    {
      number: 2,
      heading: "Miscellaneous",
      paragraphs: [
        { id: "2.1", text: "No failure to exercise a right is a waiver of it." },
        {
          id: "2.2",
          text: "The Receiving Party shall indemnify the Disclosing Party for all losses.",
        },
      ],
    },
  ],
};

/** The firm's real NDA playbook, and one contract held in memory. */
export function createFakeReviewDocuments(
  contract: Contract = SHORT_NDA,
): ContractReader & PlaybookReader {
  const firm = createFirmDocuments();
  return {
    async readContract(id) {
      if (id !== contract.id) throw new ContractNotFoundError(id, [contract.id]);
      return contract;
    },
    readPlaybook: () => firm.readPlaybook(),
  };
}
