import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { createWalletClient, formatUnits, http, zeroHash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Prisma } from "@prisma/client";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { PLATFORM_FEE_PERCENT, jobMarketAbi, type JobStatus } from "@/lib/job-market";
import type { AssessorOffer } from "@/lib/matcher";
import { MEURC_DECIMALS } from "@/lib/meurc";
import { sendEmail } from "@/server/adapters/resend";
import { listEligibleAssessors } from "@/server/assessors";
import { getJobMarketAddress, getPublicClient } from "@/server/chain";
import { prisma } from "@/server/db";
import { JobAccessDeniedError, JobNotFoundError } from "@/server/job-access";
import { readAndSyncJob } from "@/server/jobs";
import { requireAuthSession } from "@/server/siwe-session";

/** Wave radii in km; wave 3 opens the Job to every eligible Assessor. */
const WAVE_RADIUS_KM = [20, 50, Infinity] as const;
const LAST_WAVE = WAVE_RADIUS_KM.length;
const LEAF_ENCODING = ["uint256", "address"];

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

function waveWindowMs(): number {
  return Number(process.env.MATCHER_WAVE_WINDOW_SECONDS || 60) * 1000;
}

function inviteTree(onChainJobId: number, addresses: string[]) {
  return StandardMerkleTree.of(addresses.map((a) => [BigInt(onChainJobId), a]), LEAF_ENCODING);
}

async function publishWave(onChainJobId: number, inviteRoot: Hex, openToAll: boolean): Promise<Hex> {
  const key = process.env.MATCHER_PRIVATE_KEY?.trim();
  if (!key) {
    throw new Error("MATCHER_PRIVATE_KEY is not configured");
  }
  const publicClient = getPublicClient();
  const wallet = createWalletClient({
    account: privateKeyToAccount(key as Hex),
    chain: publicClient.chain,
    transport: http(publicClient.transport.url),
  });
  const hash = await wallet.writeContract({
    address: getJobMarketAddress(),
    abi: jobMarketAbi,
    functionName: "publishWave",
    args: [BigInt(onChainJobId), inviteRoot, openToAll],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error("publishWave transaction reverted");
  }
  return hash;
}

function netPayout(price: string): bigint {
  return (BigInt(price) * BigInt(100 - PLATFORM_FEE_PERCENT)) / 100n;
}

function offerEmail(job: { onChainJobId: number; category: number; publicSummary: string; price: string }, distanceKm: number | null) {
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const category = ASSET_CATEGORIES[job.category].label;
  const distance = distanceKm === null ? "nepoznata" : `oko ${Math.round(distanceKm)} km`;
  return {
    subject: `Nova ponuda posla: ${category}`,
    text: [
      `Kategorija: ${category}`,
      `Opis štete: ${job.publicSummary}`,
      `Udaljenost: ${distance}`,
      `Neto zarada: ${formatUnits(netPayout(job.price), MEURC_DECIMALS)} mEURC`,
      `Prihvati posao: ${appUrl}/assessor/offers?job=${job.onChainJobId}`,
    ].join("\n"),
  };
}

export type { AssessorOffer };

export interface WaveState {
  /** Latest published wave (0 when none). */
  wave: number;
  /** True when this call published a new wave. */
  published: boolean;
  status: JobStatus;
}

/**
 * Idempotent, request-driven Matcher step (ADR 0001): publishes the next wave of an Open Job when
 * none exists yet or the current wave's window has elapsed, and e-mails only newly invited Assessors.
 */
export async function advanceJobWaves(onChainJobId: number, now: Date = new Date()): Promise<WaveState> {
  const job = await prisma.job.findUniqueOrThrow({ where: { onChainJobId } });
  const latest = await prisma.jobWave.findFirst({ where: { onChainJobId }, orderBy: { wave: "desc" } });
  const current = latest?.wave ?? 0;
  const { status } = await readAndSyncJob(onChainJobId);
  if (
    status !== "OPEN" ||
    current >= LAST_WAVE ||
    (latest && now.getTime() - latest.publishedAt.getTime() < waveWindowMs())
  ) {
    return { wave: current, published: false, status };
  }

  const wave = current + 1;
  const radius = WAVE_RADIUS_KM[wave - 1];
  const eligible = (await listEligibleAssessors(job.category)).map((a) => ({
    address: a.walletAddress,
    email: a.email,
    distanceKm: job.latitude === null || job.longitude === null ? null : haversineKm(job.latitude, job.longitude, a.latitude, a.longitude),
  }));
  const previous = await prisma.jobInvite.findMany({ where: { onChainJobId } });
  const invited = new Set(previous.map((i) => i.assessorAddress));
  const fresh = eligible.filter(
    (a) => !invited.has(a.address) && (radius === Infinity || (a.distanceKm !== null && a.distanceKm <= radius))
  );
  // Cumulative: earlier invitees stay in the root.
  const addresses = [...invited, ...fresh.map((a) => a.address)];
  const inviteRoot = (addresses.length ? inviteTree(onChainJobId, addresses).root : zeroHash) as Hex;
  const openToAll = wave === LAST_WAVE;

  // The row claims the wave, so concurrent requests cannot publish it twice.
  try {
    await prisma.jobWave.create({ data: { onChainJobId, wave, inviteRoot, openToAll, publishedAt: now } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { wave: current, published: false, status };
    }
    throw err;
  }
  let txHash: Hex;
  try {
    txHash = await publishWave(onChainJobId, inviteRoot, openToAll);
  } catch (err) {
    await prisma.jobWave.delete({ where: { onChainJobId_wave: { onChainJobId, wave } } });
    throw err;
  }
  await prisma.jobWave.update({ where: { onChainJobId_wave: { onChainJobId, wave } }, data: { txHash } });
  await prisma.jobInvite.createMany({
    data: fresh.map((a) => ({ onChainJobId, assessorAddress: a.address, wave, distanceKm: a.distanceKm })),
    skipDuplicates: true,
  });

  for (const a of fresh) {
    try {
      await sendEmail({ to: a.email, ...offerEmail(job, a.distanceKm) });
      await prisma.jobInvite.update({
        where: { onChainJobId_assessorAddress: { onChainJobId, assessorAddress: a.address } },
        data: { emailedAt: new Date() },
      });
    } catch (err) {
      // A failed e-mail must not undo the published wave; the offer stays listed for the Assessor.
      console.error(`Matcher e-mail to ${a.address} for Job ${onChainJobId} failed`, err);
    }
  }
  return { wave, published: true, status };
}


/**
 * `advanceJobWaves` for a request by the Job's Client or an Assessor already invited to it, so no
 * other session can make the server spend Matcher gas.
 */
export async function advanceJobWavesAsParticipant(
  token: string | null | undefined,
  onChainJobId: number
): Promise<WaveState> {
  const { address } = await requireAuthSession(token);
  const job = await prisma.job.findUnique({ where: { onChainJobId } });
  if (!job) throw new JobNotFoundError();
  const invited =
    job.clientAddress === address ||
    (await prisma.jobInvite.count({ where: { onChainJobId, assessorAddress: address } })) > 0;
  if (!invited) throw new JobAccessDeniedError("Only the Job's Client or an invited Assessor can advance its waves");
  return advanceJobWaves(onChainJobId);
}

/**
 * Open Jobs the session Assessor is invited to, each with its `acceptJob` Merkle proof.
 * Advances each Job's waves first, so opening the offers page also drives the Matcher.
 */
export async function listAssessorOffers(token: string | null | undefined): Promise<AssessorOffer[]> {
  const { address } = await requireAuthSession(token);
  const mine = await prisma.jobInvite.findMany({ where: { assessorAddress: address }, orderBy: { createdAt: "desc" } });
  const offers: AssessorOffer[] = [];
  for (const invite of mine) {
    const { onChainJobId } = invite;
    const job = await prisma.job.findUnique({ where: { onChainJobId } });
    if (!job || job.status !== "OPEN") continue;
    const { status } = await advanceJobWaves(onChainJobId);
    if (status !== "OPEN") continue;
    const latest = await prisma.jobWave.findFirstOrThrow({ where: { onChainJobId }, orderBy: { wave: "desc" } });
    const invitees = await prisma.jobInvite.findMany({ where: { onChainJobId, wave: { lte: latest.wave } } });
    const tree = inviteTree(onChainJobId, invitees.map((i) => i.assessorAddress));
    offers.push({
      onChainJobId,
      category: job.category,
      categoryLabel: ASSET_CATEGORIES[job.category].label,
      publicSummary: job.publicSummary,
      distanceKm: invite.distanceKm,
      netPayout: netPayout(job.price).toString(),
      wave: latest.wave,
      openToAll: latest.openToAll,
      proof: tree.getProof([BigInt(onChainJobId), address]) as Hex[],
    });
  }
  return offers;
}
