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

/** Platform fee withheld from the escrow at payout (Figma: "Naknada platforme (10%)"). */
export const PLATFORM_FEE_PERCENT = 10;

/** Mirrors `JobMarket.ACCEPT_WINDOW`: a Job can be accepted until `postJob` time + this window. */
export const ACCEPT_WINDOW_SECONDS = 5 * 60;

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
  ],
} as const;

export const jobMarketAbi = [
  { type: "function", name: "SUPER_ADMIN", inputs: [], outputs: [{ name: "", type: "bytes32" }], stateMutability: "view" },
  { type: "function", name: "MATCHER", inputs: [], outputs: [{ name: "", type: "bytes32" }], stateMutability: "view" },
  {
    type: "function",
    name: "ACCEPT_WINDOW",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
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
  // Custom errors the accept/expire UI decodes from simulated reverts.
  { type: "error", name: "JobNotOpen", inputs: [] },
  { type: "error", name: "AcceptWindowClosed", inputs: [] },
  { type: "error", name: "AcceptWindowOpen", inputs: [] },
  { type: "error", name: "NotEligibleAssessor", inputs: [] },
  { type: "error", name: "NotInvited", inputs: [] },
] as const;
