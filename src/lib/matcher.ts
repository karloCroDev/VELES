import type { Hex } from "viem";

/** A Job the Matcher offers to the session Assessor (`listAssessorOffersAction`). */
export interface AssessorOffer {
  onChainJobId: number;
  category: number;
  categoryLabel: string;
  publicSummary: string;
  distanceKm: number | null;
  /** Net mEURC base units after the platform fee (decimal string). */
  netPayout: string;
  wave: number;
  openToAll: boolean;
  /** Unix seconds; `acceptJob` reverts with `AcceptWindowClosed` from then on. */
  acceptDeadline: number;
  /** Merkle proof for `JobMarket.acceptJob(jobId, proof)` (empty when the Job is open to all). */
  proof: Hex[];
}
