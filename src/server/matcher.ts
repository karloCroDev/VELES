import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { createWalletClient, formatUnits, http, zeroHash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Prisma, type JobWave } from "@prisma/client";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { jobMarketAbi, type JobStatus } from "@/lib/job-market";
import type { AssessorOffer } from "@/lib/matcher";
import { MEURC_DECIMALS } from "@/lib/meurc";
import { sendEmail } from "@/server/adapters/resend";
import { listEligibleAssessors } from "@/server/assessors";
import {
  getAssessorRegistryAddress,
  getJobMarketAddress,
  getPublicClient,
  readFeeBps,
  readPlatformConfig,
  readPlatformWindows,
} from "@/server/chain";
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

/** Drops a reopened Job's waves and invites (inside the caller's sync transaction) so the next request publishes Wave 1. */
export async function resetJobWaves(tx: Prisma.TransactionClient, onChainJobId: number) {
  await tx.jobWave.deleteMany({ where: { onChainJobId } });
  await tx.jobInvite.deleteMany({ where: { onChainJobId } });
}

function waveWindowOverrideMs(): number | null {
  const raw = process.env.MATCHER_WAVE_WINDOW_SECONDS?.trim();
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

async function resolveWaveWindowMs(onChainWaveWindow?: number): Promise<number> {
  const override = waveWindowOverrideMs();
  if (override !== null) return override;
  const waveWindow = onChainWaveWindow ?? (await readPlatformWindows()).waveWindow;
  return waveWindow * 1000;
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

function netPayout(price: string, feeBps: number): bigint {
  const gross = BigInt(price);
  const fee = (gross * BigInt(feeBps)) / 10_000n;
  return gross - fee;
}

function offerEmail(
  job: { onChainJobId: number; category: number; publicSummary: string; price: string },
  distanceKm: number | null,
  feeBps: number
) {
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const category = ASSET_CATEGORIES[job.category].label;
  const distance = distanceKm === null ? "nepoznata" : `oko ${Math.round(distanceKm)} km`;
  return {
    subject: `Nova ponuda posla: ${category}`,
    text: [
      `Kategorija: ${category}`,
      `Opis štete: ${job.publicSummary}`,
      `Udaljenost: ${distance}`,
      `Neto zarada: ${formatUnits(netPayout(job.price, feeBps), MEURC_DECIMALS)} mEURC`,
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
  // Sync first: a reopened Job has its old waves dropped here.
  const { status } = await readAndSyncJob(onChainJobId);
  const latest = await prisma.jobWave.findFirst({ where: { onChainJobId }, orderBy: { wave: "desc" } });
  const current = latest?.wave ?? 0;
  if (
    status !== "OPEN" ||
    current >= LAST_WAVE ||
    (latest && now.getTime() - latest.publishedAt.getTime() < (await resolveWaveWindowMs()))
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

  if (fresh.length) {
    const feeBps = await readFeeBps();
    for (const a of fresh) {
      try {
        await sendEmail({ to: a.email, ...offerEmail(job, a.distanceKm, feeBps) });
        await prisma.jobInvite.update({
          where: { onChainJobId_assessorAddress: { onChainJobId, assessorAddress: a.address } },
          data: { emailedAt: new Date() },
        });
      } catch (err) {
        // A failed e-mail must not undo the published wave; the offer stays listed for the Assessor.
        console.error(`Matcher e-mail to ${a.address} for Job ${onChainJobId} failed`, err);
      }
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

/** Upper bound on waves one offers request may publish (each is a Matcher transaction). */
const MAX_WAVES_PER_REQUEST = 5;

function latestWaves(waves: JobWave[]): Map<number, JobWave> {
  const latest = new Map<number, JobWave>();
  for (const w of waves) {
    if ((latest.get(w.onChainJobId)?.wave ?? 0) < w.wave) latest.set(w.onChainJobId, w);
  }
  return latest;
}

/**
 * Open Jobs offered to the session Assessor: those it was invited to, plus open-to-all Jobs in its
 * categories while it is eligible on chain (also Assessors registered after Wave 3). Each offer has
 * its `acceptDeadline` and `acceptJob` Merkle proof. The request also drives the Matcher (ADR 0001):
 * Jobs in the Assessor's categories whose wave window elapsed advance here (bounded), so waves do not
 * stall when the Client never opens the Job page.
 */
export async function listAssessorOffers(token: string | null | undefined, now: Date = new Date()): Promise<AssessorOffer[]> {
  const { address } = await requireAuthSession(token);
  const me = await prisma.assessor.findUnique({ where: { walletAddress: address } });
  if (!me) return [];
  const categories = ASSET_CATEGORIES.filter((c) => (me.categories & (1 << c.bit)) !== 0).map((c) => c.bit);
  const nowSeconds = BigInt(Math.floor(now.getTime() / 1000));
  const { feeBps, waveWindow, acceptWindow } = await readPlatformConfig();
  // Older Jobs are past `acceptDeadline`: they can only expire, so they are neither offered nor advanced.
  const jobs = await prisma.job.findMany({
    where: {
      status: "OPEN",
      category: { in: categories },
      OR: [
        { acceptDeadline: { gt: nowSeconds } },
        {
          acceptDeadline: null,
          createdAt: { gt: new Date(now.getTime() - acceptWindow * 1000) },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
  });
  const ids = jobs.map((j) => j.onChainJobId);
  const waveRows = () => prisma.jobWave.findMany({ where: { onChainJobId: { in: ids } } });

  let latest = latestWaves(await waveRows());
  const cutoff = now.getTime() - (await resolveWaveWindowMs(waveWindow));
  // shortcut: newest due Jobs first, so Jobs whose wave keeps failing cannot starve fresh ones; a busy market needs a queue.
  const due = jobs
    .filter((j) => {
      const w = latest.get(j.onChainJobId);
      return !w || (w.wave < LAST_WAVE && w.publishedAt.getTime() <= cutoff);
    })
    .slice(0, MAX_WAVES_PER_REQUEST);
  for (const j of due) {
    // A Matcher failure must not hide the Assessor's other offers.
    await advanceJobWaves(j.onChainJobId, now).catch((err) =>
      console.error(`Matcher wave for Job ${j.onChainJobId} failed`, err)
    );
  }
  if (due.length) latest = latestWaves(await waveRows());

  const invites = await prisma.jobInvite.findMany({ where: { onChainJobId: { in: ids } } });
  const mine = new Map(invites.filter((i) => i.assessorAddress === address).map((i) => [i.onChainJobId, i]));
  const candidates = jobs.filter((j) => latest.has(j.onChainJobId) && (mine.has(j.onChainJobId) || latest.get(j.onChainJobId)!.openToAll));

  // Open-to-all needs current on-chain eligibility (`acceptJob` checks it); one read per category.
  const openCategories = [...new Set(candidates.filter((j) => !mine.has(j.onChainJobId)).map((j) => j.category))];
  const eligible = new Set<number>();
  if (me.active && openCategories.length) {
    const client = getPublicClient();
    const registry = getAssessorRegistryAddress();
    const reads = await Promise.all(
      openCategories.map((category) =>
        client.readContract({ address: registry, abi: assessorRegistryAbi, functionName: "isEligible", args: [address, category] })
      )
    );
    openCategories.forEach((category, i) => reads[i] && eligible.add(category));
  }
  const offered = candidates.filter((j) => mine.has(j.onChainJobId) || eligible.has(j.category));

  // Parallel chain reads: drop Jobs accepted or cancelled since the last sync, and read `acceptDeadline`.
  const onChain = await Promise.allSettled(offered.map((j) => readAndSyncJob(j.onChainJobId)));
  return offered.flatMap((job, i) => {
    const read = onChain[i];
    if (read.status !== "fulfilled" || read.value.status !== "OPEN" || read.value.acceptDeadline <= nowSeconds) return [];
    const { onChainJobId } = job;
    const wave = latest.get(onChainJobId)!;
    const invite = mine.get(onChainJobId);
    const proof = invite
      ? (inviteTree(
          onChainJobId,
          invites.filter((i) => i.onChainJobId === onChainJobId && i.wave <= wave.wave).map((i) => i.assessorAddress)
        ).getProof([BigInt(onChainJobId), address]) as Hex[])
      : [];
    const distanceKm = invite
      ? invite.distanceKm
      : job.latitude === null || job.longitude === null
        ? null
        : haversineKm(job.latitude, job.longitude, me.latitude, me.longitude);
    return [
      {
        onChainJobId,
        category: job.category,
        categoryLabel: ASSET_CATEGORIES[job.category].label,
        publicSummary: job.publicSummary,
        distanceKm,
        netPayout: netPayout(job.price, feeBps).toString(),
        wave: wave.wave,
        openToAll: wave.openToAll,
        acceptDeadline: Number(read.value.acceptDeadline),
        proof,
      },
    ];
  });
}
