import { formatUnits, getAddress, isAddressEqual, isHash, parseEventLogs, zeroAddress } from "viem";
import { z } from "zod";
import type { Job } from "@prisma/client";
import { formatMeurc, type ClientJob, type JobStatus as ClientJobStatus } from "@/components/client/data";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { JOB_STATUSES, jobMarketAbi, type JobStatus } from "@/lib/job-market";
import { MEURC_DECIMALS } from "@/lib/meurc";
import { formatHrDate } from "@/lib/utils";
import { geocode } from "@/server/adapters/nominatim";
import { getJobMarketAddress, getPublicClient } from "@/server/chain";
import { prisma } from "@/server/db";
import { JobAccessDeniedError, JobNotFoundError } from "@/server/job-access";
import { advanceJobWaves } from "@/server/matcher";
import { requireAuthSession } from "@/server/siwe-session";

/** Encrypted description + photos (10 × 10 MB JPG/PNG, base64-inflated) must fit. */
export const MAX_ENCRYPTED_UPLOAD_BYTES = 150 * 1024 * 1024;

const txHashSchema = z.string().refine((v) => isHash(v), "Invalid transaction hash") as z.ZodType<`0x${string}`>;
// Raw AES-256 key: 32 bytes = 44 base64 characters.
const aesKeySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "Invalid AES-256 key");

export const recordSchema = z.object({
  txHash: txHashSchema,
  location: z.string().trim().min(3).max(200),
  descriptionKey: aesKeySchema,
});

export const disputeReasonSchema = z.string().trim().min(3).max(2000);

/**
 * Verifies a `postJob` receipt on chain and stores the off-chain Job data (location, AES key)
 * bound to the on-chain jobId. Only the Job's Client may record it; repeat calls keep the first key.
 */
export async function recordPostedJob(
  token: string | null | undefined,
  input: z.input<typeof recordSchema>
): Promise<{ onChainJobId: number; status: string; price: string }> {
  const session = await requireAuthSession(token);
  const { txHash, location, descriptionKey } = recordSchema.parse(input);
  const jobMarket = getJobMarketAddress();

  const receipt = await getPublicClient().getTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error("postJob transaction reverted");
  }
  const [posted] = parseEventLogs({
    abi: jobMarketAbi,
    eventName: "JobPosted",
    logs: receipt.logs.filter((log) => isAddressEqual(log.address, jobMarket)),
  });
  if (!posted) {
    throw new Error("Transaction did not emit JobPosted from JobMarket");
  }
  if (!isAddressEqual(posted.args.client, session.address)) {
    throw new Error("Only the Job's Client can record it");
  }

  // A geocoding outage must not lose the key; the stored location can be geocoded again later.
  const point = await geocode(location).catch(() => null);
  const onChainJobId = Number(posted.args.jobId);
  const job = await prisma.job.upsert({
    where: { onChainJobId },
    update: {},
    create: {
      onChainJobId,
      clientAddress: session.address,
      txHash,
      category: posted.args.category,
      price: posted.args.price.toString(),
      descriptionCid: posted.args.descriptionCid,
      publicSummary: posted.args.publicSummary,
      descriptionKey,
      location,
      latitude: point?.lat ?? null,
      longitude: point?.lon ?? null,
    },
  });
  // Wave 1; a Matcher failure must not lose the recorded Job, later requests retry the wave.
  await advanceJobWaves(onChainJobId).catch((err) => console.error(`Matcher wave for Job ${onChainJobId} failed`, err));
  return { onChainJobId, status: job.status, price: job.price };
}

/**
 * Reads the Job from JobMarket and mirrors its status and assigned Assessor into PostgreSQL
 * (covers `cancelJob`, `acceptJob` and `expireJob` receipts without trusting the caller).
 */
export async function readAndSyncJob(onChainJobId: number) {
  const job = await getPublicClient().readContract({
    address: getJobMarketAddress(),
    abi: jobMarketAbi,
    functionName: "getJob",
    args: [BigInt(onChainJobId)],
  });
  // An unknown jobId reads as a zeroed (Open) struct; never mirror or act on it.
  if (job.client === zeroAddress) throw new JobNotFoundError("Job is not on the configured JobMarket");
  const status = JOB_STATUSES[job.status];
  const assessorAddress = job.assessor === zeroAddress ? null : getAddress(job.assessor);
  const data = { status, assessorAddress, acceptDeadline: job.acceptDeadline };
  await prisma.$transaction(async (tx) => {
    // Open again after an assignment or with a new deadline: `reclaimMissed(jobId, true)`. The
    // conditional update lets one request win; it drops the old waves so the Matcher restarts at Wave 1.
    const reopened =
      status === "OPEN" &&
      (
        await tx.job.updateMany({
          where: {
            onChainJobId,
            OR: [{ assessorAddress: { not: null } }, { acceptDeadline: { not: job.acceptDeadline } }],
          },
          data,
        })
      ).count > 0;
    if (reopened) {
      await tx.jobWave.deleteMany({ where: { onChainJobId } });
      await tx.jobInvite.deleteMany({ where: { onChainJobId } });
    } else {
      await tx.job.updateMany({ where: { onChainJobId }, data });
    }
  });
  return { ...job, status, assessorAddress };
}

/**
 * Verifies a `submitReport` receipt for the Job, emitted by the session Assessor (the on-chain
 * `job.assessor`), and stores the Assessment Report key with the CID and hash from the event.
 * The key is never stored without a valid receipt; repeat calls keep the first key.
 */
export async function recordSubmittedReport(
  token: string | null | undefined,
  onChainJobId: number,
  txHash: string,
  reportKey: string
): Promise<{ onChainJobId: number; status: JobStatus }> {
  const { address } = await requireAuthSession(token);
  const hash = txHashSchema.parse(txHash);
  const key = aesKeySchema.parse(reportKey);
  const jobMarket = getJobMarketAddress();

  const receipt = await getPublicClient().getTransactionReceipt({ hash });
  const submitted = parseEventLogs({
    abi: jobMarketAbi,
    eventName: "ReportSubmitted",
    logs: receipt.status === "success" ? receipt.logs.filter((log) => isAddressEqual(log.address, jobMarket)) : [],
  }).find((log) => log.args.jobId === BigInt(onChainJobId));
  if (!submitted) {
    throw new Error("Transaction did not emit ReportSubmitted for this Job from JobMarket");
  }
  const onChain = await readAndSyncJob(onChainJobId);
  if (
    !isAddressEqual(submitted.args.assessor, address) ||
    !onChain.assessorAddress ||
    !isAddressEqual(onChain.assessorAddress, address)
  ) {
    throw new JobAccessDeniedError("Only the Job's Assessor can record its Assessment Report");
  }
  if (!(await prisma.job.findUnique({ where: { onChainJobId } }))) throw new JobNotFoundError();
  await prisma.job.updateMany({
    where: { onChainJobId, reportKey: null },
    data: { reportKey: key, reportCid: submitted.args.reportCid, reportHash: submitted.args.reportHash },
  });
  return { onChainJobId, status: onChain.status };
}

/** The Job's Client records why it opened the dispute, once the chain shows the Job as Disputed. Off-chain only. */
export async function recordDisputeReason(
  token: string | null | undefined,
  onChainJobId: number,
  reason: string
): Promise<{ onChainJobId: number; disputeReason: string }> {
  const { address } = await requireAuthSession(token);
  const disputeReason = disputeReasonSchema.parse(reason);
  const onChain = await readAndSyncJob(onChainJobId);
  if (!isAddressEqual(onChain.client, address)) {
    throw new JobAccessDeniedError("Only the Job's Client can record the dispute reason");
  }
  if (onChain.status !== "DISPUTED") {
    throw new JobAccessDeniedError("The Job is not Disputed on chain");
  }
  const { count } = await prisma.job.updateMany({ where: { onChainJobId }, data: { disputeReason } });
  if (!count) throw new JobNotFoundError();
  return { onChainJobId, disputeReason };
}

/** Mirrors the on-chain Job status into PostgreSQL (e.g. after `cancelJob`, `acceptJob`, `expireJob`). */
export async function syncJobStatus(token: string | null | undefined, onChainJobId: number): Promise<JobStatus> {
  await requireAuthSession(token);
  return (await readAndSyncJob(onChainJobId)).status;
}

const CLIENT_JOB_STATUS: Record<JobStatus, ClientJobStatus> = {
  OPEN: "Otvoren",
  ASSIGNED: "Dodijeljen",
  REPORT_SUBMITTED: "Izvještaj predan",
  COMPLETED: "Završen",
  CANCELLED: "Otkazan",
  EXPIRED: "Istekao",
  DISPUTED: "U sporu",
};

function toClientJob(job: Job): ClientJob {
  const category = ASSET_CATEGORIES[job.category];
  const escrowMeurc = Number(formatUnits(BigInt(job.price), MEURC_DECIMALS));
  return {
    id: String(job.onChainJobId),
    categoryLabel: category.label,
    icon: category.icon,
    city: job.location,
    status: CLIENT_JOB_STATUS[job.status as JobStatus],
    publicSummary: job.publicSummary,
    detailedDescription: "Detaljan opis i slike šifrirani su na IPFS-u i vidljivi samo dodijeljenom procjenitelju.",
    cardSummary: job.publicSummary,
    cardMeta: formatMeurc(escrowMeurc),
    cardAction: "Prati posao",
    escrowMeurc,
    postedAt: formatHrDate(job.createdAt),
    location: job.location,
    photoCount: 0,
    timeline: [
      { title: "Objavljeno", description: `${formatMeurc(escrowMeurc)} zaključano u escrowu`, state: "done" },
    ],
    transactions: [{ method: "postJob", txHash: job.txHash as `0x${string}` }],
  };
}

/** The session Client's own Jobs, newest first. */
export async function listClientJobs(token: string | null | undefined): Promise<ClientJob[]> {
  const { address } = await requireAuthSession(token);
  const jobs = await prisma.job.findMany({ where: { clientAddress: address }, orderBy: { createdAt: "desc" } });
  return jobs.map(toClientJob);
}

/** One of the session Client's Jobs by on-chain jobId, or `null` (unknown id or another Client's Job). */
export async function findClientJob(token: string | null | undefined, jobId: string): Promise<ClientJob | null> {
  const { address } = await requireAuthSession(token);
  if (!/^\d{1,9}$/.test(jobId)) return null;
  const onChainJobId = Number(jobId);
  if (!(await prisma.job.findFirst({ where: { onChainJobId, clientAddress: address } }))) return null;
  // Viewing the Job drives the Matcher (ADR 0001); a Matcher failure must not hide the Job.
  const matching = await advanceJobWaves(onChainJobId).catch((err) => {
    console.error(`Matcher wave for Job ${onChainJobId} failed`, err);
    return null;
  });
  const onChain = await readAndSyncJob(onChainJobId);
  const job = await prisma.job.findUniqueOrThrow({ where: { onChainJobId } });
  const wave =
    matching?.wave ??
    (await prisma.jobWave.findFirst({ where: { onChainJobId }, orderBy: { wave: "desc" } }))?.wave ??
    0;
  return { ...toClientJob(job), wave, acceptDeadline: Number(onChain.acceptDeadline) };
}

/** Jobs the session Assessor accepted that still await or hold an Assessment Report, newest first. */
export async function listAssignedJobs(token: string | null | undefined) {
  const { address } = await requireAuthSession(token);
  return prisma.job.findMany({
    where: { assessorAddress: address, status: { in: ["ASSIGNED", "REPORT_SUBMITTED"] } },
    select: { onChainJobId: true, category: true, publicSummary: true, price: true, status: true },
    orderBy: { updatedAt: "desc" },
  });
}
