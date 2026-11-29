import { decodeFunctionData, formatUnits, getAddress, isAddressEqual, isHash, parseEventLogs, zeroAddress } from "viem";
import { z } from "zod";
import type { Job } from "@prisma/client";
import { CLIENT_JOB_STATUS, clientJobProgress, formatMeurc, type ClientJob, type ClientJobEvent } from "@/lib/client-job";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { ASSIGNED_STATUSES, JOB_STATUSES, jobMarketAbi, type JobStatus } from "@/lib/job-market";
import { MEURC_DECIMALS } from "@/lib/meurc";
import { formatHrDate } from "@/lib/utils";
import { geocode } from "@/server/adapters/nominatim";
import { getJobMarketAddress, getPublicClient, readFeeBps, readPlatformConfig } from "@/server/chain";
import { prisma } from "@/server/db";
import { JobAccessDeniedError, JobNotFoundError } from "@/server/job-access";
import { advanceJobWaves, resetJobWaves } from "@/server/matcher";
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

/** `JobMarket` logs of one event in a successful receipt; a reverted receipt yields none. */
async function jobMarketReceiptEvents<E extends "JobPosted" | "ReportSubmitted">(hash: `0x${string}`, eventName: E) {
  const receipt = await getPublicClient().getTransactionReceipt({ hash });
  const jobMarket = getJobMarketAddress();
  return {
    reverted: receipt.status !== "success",
    events: parseEventLogs({
      abi: jobMarketAbi,
      eventName,
      logs: receipt.status === "success" ? receipt.logs.filter((log) => isAddressEqual(log.address, jobMarket)) : [],
    }),
  };
}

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
  const { reverted, events } = await jobMarketReceiptEvents(txHash, "JobPosted");
  if (reverted) {
    throw new Error("postJob transaction reverted");
  }
  const [posted] = events;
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
 * A reopened Job (`reclaimMissed(jobId, true)`) also resets its Matcher waves.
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
    // conditional update lets one request win; the Matcher then restarts at Wave 1. A legacy row
    // without a mirrored acceptDeadline counts as changed (`not` never matches NULL).
    const reopened =
      status === "OPEN" &&
      (
        await tx.job.updateMany({
          where: {
            onChainJobId,
            OR: [
              { assessorAddress: { not: null } },
              { acceptDeadline: null },
              { acceptDeadline: { not: job.acceptDeadline } },
            ],
          },
          data,
        })
      ).count > 0;
    if (reopened) {
      await resetJobWaves(tx, onChainJobId);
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
  const submitted = (await jobMarketReceiptEvents(hash, "ReportSubmitted")).events.find(
    (log) => log.args.jobId === BigInt(onChainJobId)
  );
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

const toMeurc = (units: bigint) => Number(formatUnits(units, MEURC_DECIMALS));

const EVENT_KINDS = {
  JobPosted: "posted",
  JobAccepted: "accepted",
  ReportSubmitted: "reportSubmitted",
  DisputeOpened: "disputed",
  JobReopened: "reopened",
  JobCancelled: "cancelled",
  JobExpired: "expired",
} as const;
const COMPLETING = ["confirmJob", "claimAutoRelease", "resolveDispute"] as const;

function parseDeployBlock(): bigint | undefined {
  const raw = process.env.JOB_MARKET_DEPLOY_BLOCK?.trim();
  return raw && /^\d+$/.test(raw) ? BigInt(raw) : undefined;
}

async function resolveJobEventsFromBlock(
  client: ReturnType<typeof getPublicClient>,
  postTxHash?: `0x${string}`
): Promise<bigint> {
  const deployBlock = parseDeployBlock();
  if (postTxHash) {
    const receipt = await client.getTransactionReceipt({ hash: postTxHash }).catch(() => null);
    if (receipt?.blockNumber !== undefined) {
      return deployBlock !== undefined && deployBlock > receipt.blockNumber ? deployBlock : receipt.blockNumber;
    }
  }
  return deployBlock ?? 0n;
}

/** The Job's `JobMarket` events in chain order; `JobCompleted` is labelled by the function its transaction called. */
async function readClientJobEvents(onChainJobId: number, postTxHash?: `0x${string}`): Promise<ClientJobEvent[]> {
  const client = getPublicClient();
  const fromBlock = await resolveJobEventsFromBlock(client, postTxHash);
  const logs = await client.getContractEvents({ address: getJobMarketAddress(), abi: jobMarketAbi, fromBlock });
  const events: ClientJobEvent[] = [];
  for (const log of logs) {
    const args = log.args as { jobId?: bigint; assessorPayout?: bigint; fee?: bigint; clientRefund?: bigint };
    if (args.jobId !== BigInt(onChainJobId)) continue;
    if (log.eventName === "JobCompleted") {
      const { input } = await client.getTransaction({ hash: log.transactionHash });
      const { functionName } = decodeFunctionData({ abi: jobMarketAbi, data: input });
      const method = COMPLETING.find((name) => name === functionName);
      if (!method) throw new Error(`JobCompleted emitted by unexpected ${functionName}`);
      events.push({
        kind: "completed",
        txHash: log.transactionHash,
        method,
        assessorPayout: toMeurc(args.assessorPayout!),
        fee: toMeurc(args.fee!),
        clientRefund: toMeurc(args.clientRefund!),
      });
    } else if (log.eventName in EVENT_KINDS) {
      events.push({ kind: EVENT_KINDS[log.eventName as keyof typeof EVENT_KINDS], txHash: log.transactionHash });
    }
  }
  return events;
}

function toClientJob(job: Job, feeBps: number, events?: ClientJobEvent[]): ClientJob {
  const category = ASSET_CATEGORIES[job.category];
  const escrowMeurc = toMeurc(BigInt(job.price));
  const status = CLIENT_JOB_STATUS[job.status as JobStatus];
  return {
    id: String(job.onChainJobId),
    categoryLabel: category.label,
    icon: category.icon,
    city: job.location,
    status,
    publicSummary: job.publicSummary,
    detailedDescription: "Detaljan opis i slike šifrirani su na IPFS-u i vidljivi samo dodijeljenom procjenitelju.",
    cardSummary: job.publicSummary,
    cardMeta: formatMeurc(escrowMeurc),
    cardAction: "Prati posao",
    escrowMeurc,
    postedAt: formatHrDate(job.createdAt),
    location: job.location,
    photoCount: 0,
    feeBps,
    ...clientJobProgress(
      job.status as JobStatus,
      escrowMeurc,
      feeBps,
      events ?? [{ kind: "posted", txHash: job.txHash as `0x${string}` }]
    ),
  };
}

/** The session Client's own Jobs, newest first. */
export async function listClientJobs(token: string | null | undefined): Promise<ClientJob[]> {
  const { address } = await requireAuthSession(token);
  const jobs = await prisma.job.findMany({ where: { clientAddress: address }, orderBy: { createdAt: "desc" } });
  const feeBps = await readFeeBps();
  return jobs.map((job) => toClientJob(job, feeBps));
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
  // An RPC log-range failure must not hide the Job; it falls back to the postJob step.
  const events = await readClientJobEvents(onChainJobId, job.txHash as `0x${string}`).catch((err) => {
    console.error(`Reading JobMarket events for Job ${onChainJobId} failed`, err);
    return undefined;
  });
  const submittedAt = Number(onChain.reportSubmittedAt);
  const reportTx = events?.find((event) => event.kind === "reportSubmitted")?.txHash;
  const wave =
    matching?.wave ??
    (await prisma.jobWave.findFirst({ where: { onChainJobId }, orderBy: { wave: "desc" } }))?.wave ??
    0;
  const { feeBps, autoReleaseWindow } = await readPlatformConfig();
  return {
    ...toClientJob(job, feeBps, events),
    autoReleaseWindow,
    wave,
    acceptDeadline: Number(onChain.acceptDeadline),
    reportDeadline: onChain.status === "ASSIGNED" ? Number(onChain.reportDeadline) : undefined,
    report:
      submittedAt > 0
        ? {
            fileName: `Izvjestaj_procjene_${jobId}.pdf`,
            meta: `Predano ${formatHrDate(new Date(submittedAt * 1000))}`,
            ...(reportTx ? { txHash: reportTx } : {}),
            submittedAt,
          }
        : undefined,
  };
}

/** Jobs the session Assessor accepted that still await or hold an Assessment Report, newest first. */
export async function listAssignedJobs(token: string | null | undefined) {
  const { address } = await requireAuthSession(token);
  return prisma.job.findMany({
    where: { assessorAddress: address, status: { in: [...ASSIGNED_STATUSES] } },
    select: { onChainJobId: true, category: true, publicSummary: true, price: true, status: true },
    orderBy: { updatedAt: "desc" },
  });
}
