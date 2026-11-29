import { getAddress } from "viem";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { getAssessorRegistryAddress, getPublicClient } from "@/server/chain";
import { getSessionFromToken } from "@/server/siwe-session";

/** Assessor reputation counters kept by `AssessorRegistry` (the chain is the source of truth, never stored). */
export interface AssessorReputation {
  completedJobs: number;
  disputedJobs: number;
  missedJobs: number;
}

/** Reads `AssessorRegistry.getAssessor(address)` counters over RPC. */
export async function getAssessorReputation(address: string): Promise<AssessorReputation> {
  const record = await getPublicClient().readContract({
    address: getAssessorRegistryAddress(),
    abi: assessorRegistryAbi,
    functionName: "getAssessor",
    args: [getAddress(address)],
  });
  return {
    completedJobs: Number(record.completedJobs),
    disputedJobs: Number(record.disputedJobs),
    missedJobs: Number(record.missedJobs),
  };
}

/** The session wallet's counters, or `null` when signed out. */
export async function getOwnAssessorReputation(token: string | null | undefined): Promise<AssessorReputation | null> {
  const session = await getSessionFromToken(token);
  return session ? getAssessorReputation(session.address) : null;
}

export function formatReputation(r: AssessorReputation): string {
  return `završeno ${r.completedJobs} · sporovi ${r.disputedJobs} · propušteno ${r.missedJobs}`;
}
