import { isAddressEqual } from "viem";
import type { JobStatus } from "@/lib/job-market";
import { prisma } from "@/server/db";
import { readAndSyncJob } from "@/server/jobs";
import { requireAuthSession } from "@/server/siwe-session";

export class JobAccessDeniedError extends Error {
  readonly status = 403;

  constructor(message: string) {
    super(message);
    this.name = "JobAccessDeniedError";
  }
}

export class JobNotFoundError extends Error {
  readonly status = 404;

  constructor(message = "Job not found") {
    super(message);
    this.name = "JobNotFoundError";
  }
}

export interface JobSecrets {
  onChainJobId: number;
  location: string;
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

export interface AssessorContact {
  walletAddress: string;
  name: string;
  email: string;
  phone: string;
}

/** Session address, recorded Job row and the on-chain Job (authoritative for roles), synced to the DB. */
async function loadJob(token: string | null | undefined, onChainJobId: number) {
  const { address } = await requireAuthSession(token);
  const row = Number.isSafeInteger(onChainJobId)
    ? await prisma.job.findUnique({ where: { onChainJobId } })
    : null;
  if (!row) throw new JobNotFoundError();
  return { address, row, onChain: await readAndSyncJob(onChainJobId) };
}

/** Vehicle location and description key, only for the on-chain `job.assessor`. */
export async function getJobSecrets(token: string | null | undefined, onChainJobId: number): Promise<JobSecrets> {
  const { address, row, onChain } = await loadJob(token, onChainJobId);
  if (!onChain.assessorAddress || !isAddressEqual(onChain.assessorAddress, address)) {
    throw new JobAccessDeniedError("Only the assigned Assessor can read the Job location and key");
  }
  return {
    onChainJobId,
    location: row.location,
    latitude: row.latitude,
    longitude: row.longitude,
    descriptionCid: row.descriptionCid,
    descriptionKey: row.descriptionKey,
    category: row.category,
    publicSummary: row.publicSummary,
    price: row.price,
    status: onChain.status,
  };
}

/** Assigned Assessor's name, e-mail and phone, only for the on-chain `job.client` once the Job is Assigned or later. */
export async function getAssignedAssessorContact(
  token: string | null | undefined,
  onChainJobId: number
): Promise<AssessorContact> {
  const { address, onChain } = await loadJob(token, onChainJobId);
  if (!isAddressEqual(onChain.client, address)) {
    throw new JobAccessDeniedError("Only the Job's Client can read the Assessor contact");
  }
  // `job.assessor` is set only by `acceptJob`, so it marks Assigned or any later status.
  if (!onChain.assessorAddress) {
    throw new JobAccessDeniedError("The Job has no assigned Assessor yet");
  }
  const assessor = await prisma.assessor.findFirst({
    where: { walletAddress: { equals: onChain.assessorAddress, mode: "insensitive" } },
  });
  if (!assessor) throw new JobNotFoundError("Assigned Assessor is not on record");
  return { walletAddress: assessor.walletAddress, name: assessor.name, email: assessor.email, phone: assessor.phone };
}
