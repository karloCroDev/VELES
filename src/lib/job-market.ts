import { isAddress } from "viem";

/** `JobMarket.JobStatus` enum, in Solidity order. */
export const JOB_STATUSES = [
  "OPEN",
  "ASSIGNED",
  "REPORT_SUBMITTED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
  "DISPUTED",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Statuses that hold the Assignment: the Assessor still owes or holds an Assessment Report. */
export const ASSIGNED_STATUSES: readonly JobStatus[] = ["ASSIGNED", "REPORT_SUBMITTED"];
/** Statuses in which the Client may read the Assessment Report. */
export const REPORT_STATUSES: readonly JobStatus[] = ["REPORT_SUBMITTED", "DISPUTED", "COMPLETED"];
/** Statuses a Job can be in when the Super Admin dispute queue looks for Disputed Jobs (an `openDispute` may be unsynced). */
export const DISPUTE_QUEUE_STATUSES: readonly JobStatus[] = ["REPORT_SUBMITTED", "DISPUTED"];
/** Final statuses: the escrow is settled. */
export const TERMINAL_STATUSES: readonly JobStatus[] = ["COMPLETED", "CANCELLED", "EXPIRED"];

/** Platform fee withheld from the escrow at payout (Figma: "Naknada platforme (10%)"). */
export const PLATFORM_FEE_PERCENT = 10;

/** Job location, coordinates and description key: the location only for the assigned Assessor, not the Super Admin. */
export interface JobSecrets {
  onChainJobId: number;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  descriptionCid: string;
  /** AES-256-GCM key (base64) for the encrypted description and photos at `descriptionCid`. */
  descriptionKey: string;
  category: number;
  publicSummary: string;
  /** Escrowed mEURC base units (decimal string). */
  price: string;
  status: JobStatus;
}

export interface ReportSecrets {
  onChainJobId: number;
  /** IPFS CID of the encrypted Assessment Report. */
  reportCid: string;
  /** AES-256-GCM key (base64) for the Assessment Report at `reportCid`. */
  reportKey: string;
  /** keccak256 of the encrypted Assessment Report, as recorded on chain. */
  reportHash: string;
  status: JobStatus;
}

export interface Dispute {
  onChainJobId: number;
  clientAddress: string;
  assessorAddress: string | null;
  /** Escrowed mEURC base units (decimal string). */
  price: string;
  disputeReason: string | null;
  descriptionCid: string;
  reportCid: string | null;
}

/** Default demo value of `JobMarket.waveWindow`: delay between Matcher invite waves. */
export const WAVE_WINDOW_SECONDS = 60;

/** Default demo value of `JobMarket.acceptWindow`: a Job can be accepted until `postJob` time + this window. */
export const ACCEPT_WINDOW_SECONDS = 5 * 60;

/** Default demo value of `JobMarket.reportWindow`: the Assessment Report is due by `acceptJob` time + this window (demo for 48 h). */
export const REPORT_WINDOW_SECONDS = 3 * 60;

/** Default demo value of `JobMarket.autoReleaseWindow`: the Client can confirm or dispute until `submitReport` time + this window (demo for 72 h). */
export const AUTO_RELEASE_WINDOW_SECONDS = 2 * 60;

/** Browser-side JobMarket address (`NEXT_PUBLIC_JOB_MARKET_ADDRESS`). */
export function getConfiguredJobMarketAddress(): `0x${string}` | null {
  const value = process.env.NEXT_PUBLIC_JOB_MARKET_ADDRESS?.trim();
  return value && isAddress(value) ? value : null;
}

const jobTuple = {
  type: "tuple",
  components: [
    { name: "client", type: "address" },
    { name: "category", type: "uint8" },
    { name: "status", type: "uint8" },
    { name: "price", type: "uint256" },
    { name: "vehicleCommitment", type: "uint256" },
    { name: "descriptionHash", type: "bytes32" },
    { name: "descriptionCid", type: "string" },
    { name: "publicSummary", type: "string" },
    { name: "assessor", type: "address" },
    { name: "acceptDeadline", type: "uint256" },
    { name: "inviteRoot", type: "bytes32" },
    { name: "openToAll", type: "bool" },
    { name: "reportDeadline", type: "uint256" },
    { name: "reportHash", type: "bytes32" },
    { name: "reportCid", type: "string" },
    { name: "reportSubmittedAt", type: "uint256" },
  ],
} as const;

export const jobMarketAbi = [
  { type: "function", name: "SUPER_ADMIN", inputs: [], outputs: [{ name: "", type: "bytes32" }], stateMutability: "view" },
  { type: "function", name: "MATCHER", inputs: [], outputs: [{ name: "", type: "bytes32" }], stateMutability: "view" },
  { type: "function", name: "MAX_FEE_BPS", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "MIN_WINDOW", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "MAX_WINDOW", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "CATEGORY_COUNT", inputs: [], outputs: [{ name: "", type: "uint8" }], stateMutability: "view" },
  { type: "function", name: "SNARK_SCALAR_FIELD", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "waveWindow", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "acceptWindow", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "reportWindow", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "autoReleaseWindow", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "feeBps", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "treasury", inputs: [], outputs: [{ name: "", type: "address" }], stateMutability: "view" },
  {
    type: "function",
    name: "hasRole",
    inputs: [
      { name: "role", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "categoryPrice",
    inputs: [{ name: "category", type: "uint8" }],
    outputs: [{ name: "price", type: "uint256" }],
    stateMutability: "view",
  },
  { type: "function", name: "registryAx", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "registryAy", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  {
    type: "function",
    name: "getJob",
    inputs: [{ name: "jobId", type: "uint256" }],
    outputs: [{ name: "", ...jobTuple }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "postJob",
    inputs: [
      { name: "category", type: "uint8" },
      { name: "vehicleCommitment", type: "uint256" },
      { name: "descriptionHash", type: "bytes32" },
      { name: "descriptionCid", type: "string" },
      { name: "publicSummary", type: "string" },
      {
        name: "proof",
        type: "tuple",
        components: [
          { name: "timestamp", type: "uint256" },
          { name: "a", type: "uint256[2]" },
          { name: "b", type: "uint256[2][2]" },
          { name: "c", type: "uint256[2]" },
        ],
      },
    ],
    outputs: [{ name: "jobId", type: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "cancelJob",
    inputs: [{ name: "jobId", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "publishWave",
    inputs: [
      { name: "jobId", type: "uint256" },
      { name: "inviteRoot", type: "bytes32" },
      { name: "openToAll", type: "bool" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "acceptJob",
    inputs: [
      { name: "jobId", type: "uint256" },
      { name: "proof", type: "bytes32[]" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "expireJob",
    inputs: [{ name: "jobId", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "submitReport",
    inputs: [
      { name: "jobId", type: "uint256" },
      { name: "reportHash", type: "bytes32" },
      { name: "reportCid", type: "string" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  { type: "function", name: "confirmJob", inputs: [{ name: "jobId", type: "uint256" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "claimAutoRelease", inputs: [{ name: "jobId", type: "uint256" }], outputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "openDispute", inputs: [{ name: "jobId", type: "uint256" }], outputs: [], stateMutability: "nonpayable" },
  {
    type: "function",
    name: "resolveDispute",
    inputs: [
      { name: "jobId", type: "uint256" },
      { name: "assessorBps", type: "uint16" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "reclaimMissed",
    inputs: [
      { name: "jobId", type: "uint256" },
      { name: "reopen", type: "bool" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setFee",
    inputs: [
      { name: "feeBps_", type: "uint256" },
      { name: "treasury_", type: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setWindows",
    inputs: [
      { name: "waveWindow_", type: "uint256" },
      { name: "acceptWindow_", type: "uint256" },
      { name: "reportWindow_", type: "uint256" },
      { name: "autoReleaseWindow_", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setRegistryPublicKey",
    inputs: [
      { name: "registryAx_", type: "uint256" },
      { name: "registryAy_", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setCategoryPrice",
    inputs: [
      { name: "category", type: "uint8" },
      { name: "price", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setCategoryPrices",
    inputs: [
      { name: "categories", type: "uint8[]" },
      { name: "prices", type: "uint256[]" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "event",
    name: "ReportSubmitted",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "assessor", type: "address", indexed: true },
      { name: "reportHash", type: "bytes32", indexed: false },
      { name: "reportCid", type: "string", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "JobCompleted",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "assessor", type: "address", indexed: true },
      { name: "assessorPayout", type: "uint256", indexed: false },
      { name: "fee", type: "uint256", indexed: false },
      { name: "clientRefund", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "DisputeOpened",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "client", type: "address", indexed: true },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "JobReopened",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "missedAssessor", type: "address", indexed: true },
      { name: "acceptDeadline", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "JobCancelled",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "client", type: "address", indexed: true },
      { name: "refund", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "WavePublished",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "inviteRoot", type: "bytes32", indexed: false },
      { name: "openToAll", type: "bool", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "JobAccepted",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "assessor", type: "address", indexed: true },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "JobExpired",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "client", type: "address", indexed: true },
      { name: "refund", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "JobPosted",
    inputs: [
      { name: "jobId", type: "uint256", indexed: true },
      { name: "client", type: "address", indexed: true },
      { name: "category", type: "uint8", indexed: false },
      { name: "price", type: "uint256", indexed: false },
      { name: "vehicleCommitment", type: "uint256", indexed: false },
      { name: "descriptionHash", type: "bytes32", indexed: false },
      { name: "descriptionCid", type: "string", indexed: false },
      { name: "publicSummary", type: "string", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "CategoryPriceSet",
    inputs: [
      { name: "category", type: "uint8", indexed: true },
      { name: "price", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "FeeUpdated",
    inputs: [
      { name: "feeBps", type: "uint256", indexed: false },
      { name: "treasury", type: "address", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "WindowsUpdated",
    inputs: [
      { name: "waveWindow", type: "uint256", indexed: false },
      { name: "acceptWindow", type: "uint256", indexed: false },
      { name: "reportWindow", type: "uint256", indexed: false },
      { name: "autoReleaseWindow", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "RegistryPublicKeyRotated",
    inputs: [
      { name: "registryAx", type: "uint256", indexed: false },
      { name: "registryAy", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  // Custom errors the accept/expire UI decodes from simulated reverts.
  { type: "error", name: "JobNotOpen", inputs: [] },
  { type: "error", name: "AcceptWindowClosed", inputs: [] },
  { type: "error", name: "AcceptWindowOpen", inputs: [] },
  { type: "error", name: "NotEligibleAssessor", inputs: [] },
  { type: "error", name: "NotInvited", inputs: [] },
  // Custom errors of the report, payout, missed and dispute flows.
  { type: "error", name: "NotJobClient", inputs: [] },
  { type: "error", name: "NotJobAssessor", inputs: [] },
  { type: "error", name: "JobNotAssigned", inputs: [] },
  { type: "error", name: "ReportWindowClosed", inputs: [] },
  { type: "error", name: "ReportWindowOpen", inputs: [] },
  { type: "error", name: "ReportNotSubmitted", inputs: [] },
  { type: "error", name: "AutoReleaseWindowOpen", inputs: [] },
  { type: "error", name: "AutoReleaseWindowClosed", inputs: [] },
  { type: "error", name: "JobNotDisputed", inputs: [] },
  { type: "error", name: "InvalidAssessorBps", inputs: [] },
  // Custom errors of Super Admin configuration and category pricing.
  { type: "error", name: "UnpricedCategory", inputs: [{ name: "category", type: "uint8" }] },
  { type: "error", name: "InvalidFeeBps", inputs: [] },
  { type: "error", name: "ZeroTreasuryAddress", inputs: [] },
  { type: "error", name: "InvalidWindow", inputs: [] },
  { type: "error", name: "InvalidRegistryPublicKey", inputs: [] },
  { type: "error", name: "InvalidCategory", inputs: [{ name: "category", type: "uint8" }] },
  { type: "error", name: "ArrayLengthMismatch", inputs: [] },
] as const;
