import { isAddressEqual, isHash, parseEventLogs } from "viem";
import { z } from "zod";
import { JOB_STATUSES, jobMarketAbi, type JobStatus } from "@/lib/job-market";
import { geocode } from "@/server/adapters/nominatim";
import { getJobMarketAddress, getPublicClient } from "@/server/chain";
import { prisma } from "@/server/db";
import { requireAuthSession } from "@/server/siwe-session";

/** Encrypted description + photos (10 × 10 MB JPG/PNG, base64-inflated) must fit. */
export const MAX_ENCRYPTED_UPLOAD_BYTES = 150 * 1024 * 1024;

const recordSchema = z.object({
  txHash: z.string().refine((v) => isHash(v), "Invalid transaction hash") as z.ZodType<`0x${string}`>,
  location: z.string().trim().min(3).max(200),
  // Raw AES-256 key: 32 bytes = 44 base64 characters.
  descriptionKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "Invalid AES-256 key"),
});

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
      descriptionKey,
      location,
      latitude: point?.lat ?? null,
      longitude: point?.lon ?? null,
    },
  });
  return { onChainJobId, status: job.status, price: job.price };
}

/** Mirrors the on-chain Job status into PostgreSQL (e.g. after `cancelJob`). */
export async function syncJobStatus(token: string | null | undefined, onChainJobId: number): Promise<JobStatus> {
  await requireAuthSession(token);
  const job = await getPublicClient().readContract({
    address: getJobMarketAddress(),
    abi: jobMarketAbi,
    functionName: "getJob",
    args: [BigInt(onChainJobId)],
  });
  const status = JOB_STATUSES[job.status];
  await prisma.job.updateMany({ where: { onChainJobId }, data: { status } });
  return status;
}
