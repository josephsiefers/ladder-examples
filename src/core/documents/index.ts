// Translation layer over the fake firm's systems (data/firm). Firm data is reached only through here.
export { CLAUSE_TYPES, type ClauseType } from "./clause-types";
export {
  type Contract,
  MalformedContractError,
  type Paragraph,
  parseContract,
  type Section,
} from "./contract";
export {
  ContractNotFoundError,
  type ContractReader,
  createFirmDocuments,
  type FirmDocuments,
  type PlaybookReader,
} from "./firm";
export {
  AMBIGUITIES,
  type Ambiguity,
  DOC_TYPES,
  type DocType,
  type IntakeDesk,
  type IntakeDocument,
  IntakeNotFoundError,
  type IntakeParagraph,
  MalformedIntakeError,
  QUEUES,
  type Queue,
  type RoutingReceipt,
  type RoutingRecord,
  type RoutingRequest,
  renderIntakeForPrompt,
  TITLE_EVIDENCE,
} from "./intake";
export { withMemoryQueues } from "./memory-queues";
export {
  type GoverningLawThresholds,
  MalformedPlaybookError,
  type Playbook,
  type PlaybookEntry,
  type SurvivalThresholds,
} from "./playbook";
export { renderContractForPrompt } from "./render";
