import { getAddress, isAddressEqual } from "viem";
import type { JobStatus } from "@/lib/job-market";
import { hasSuperAdminRole } from "@/server/chain";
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

/** Super Admin access to a Job's keys exists only while the Job is Disputed on chain. */
async function isDisputeReviewer(address: `0x${string}`, status: JobStatus): Promise<boolean> {
  return status === "DISPUTED" && (await hasSuperAdminRole(address));
}

/** Vehicle location and description key, for the on-chain `job.assessor` (and a Super Admin while Disputed). */
export async function getJobSecrets(token: string | null | undefined, onChainJobId: number): Promise<JobSecrets> {
  const { address, row, onChain } = await loadJob(token, onChainJobId);
  const isAssessor = !!onChain.assessorAddress && isAddressEqual(onChain.assessorAddress, address);
  if (!isAssessor && !(await isDisputeReviewer(address, onChain.status))) {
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

const REPORT_STATUSES: readonly JobStatus[] = ["REPORT_SUBMITTED", "DISPUTED", "COMPLETED"];

/** Assessment Report key and CID, for the on-chain `job.client` once submitted (and a Super Admin while Disputed). */
export async function getReportSecrets(token: string | null | undefined, onChainJobId: number): Promise<ReportSecrets> {
  const { address, row, onChain } = await loadJob(token, onChainJobId);
  const isClient = isAddressEqual(onChain.client, address) && REPORT_STATUSES.includes(onChain.status);
  if (!isClient && !(await isDisputeReviewer(address, onChain.status))) {
    throw new JobAccessDeniedError("Only the Job's Client can read the Assessment Report key");
  }
  if (!row.reportKey || !row.reportCid || !row.reportHash) {
    throw new JobNotFoundError("Assessment Report key is not recorded yet");
  }
  return { onChainJobId, reportCid: row.reportCid, reportKey: row.reportKey, reportHash: row.reportHash, status: onChain.status };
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

/** Disputed Jobs for the Super Admin review queue, oldest first. */
export async function listDisputes(token: string | null | undefined): Promise<Dispute[]> {
  const { address } = await requireAuthSession(token);
  if (!(await hasSuperAdminRole(address))) {
    throw new JobAccessDeniedError("Only a Super Admin can list disputes");
  }
  // shortcut: re-reads every ReportSubmitted/Disputed Job so an unsynced `openDispute` shows up; add an index or cursor when the queue grows.
  const rows = await prisma.job.findMany({
    where: { status: { in: ["REPORT_SUBMITTED", "DISPUTED"] } },
    orderBy: { updatedAt: "asc" },
  });
  const onChain = await Promise.allSettled(rows.map((r) => readAndSyncJob(r.onChainJobId)));
  return rows.flatMap((row, i) => {
    const read = onChain[i];
    if (read.status !== "fulfilled" || read.value.status !== "DISPUTED") return [];
    return [
      {
        onChainJobId: row.onChainJobId,
        clientAddress: getAddress(read.value.client),
        assessorAddress: read.value.assessorAddress,
        price: row.price,
        disputeReason: row.disputeReason,
        descriptionCid: row.descriptionCid,
        reportCid: row.reportCid,
      },
    ];
  });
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
  const assessor = await prisma.assessor.findUnique({ where: { walletAddress: getAddress(onChain.assessorAddress) } });
  if (!assessor) throw new JobNotFoundError("Assigned Assessor is not on record");
  return { walletAddress: assessor.walletAddress, name: assessor.name, email: assessor.email, phone: assessor.phone };
}
