import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { parseEther, parseEventLogs, zeroHash } from "viem";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { prisma } from "@/server/db";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { issueOwnershipCredential } from "@/server/registry";
import { recordPostedJob } from "@/server/jobs";
import { advanceJobWaves, advanceJobWavesAsParticipant, listAssessorOffers } from "@/server/matcher";
import { getRegistryPublicKey } from "@/server/registry-eddsa";
import { getIssuerPublicKey, signAssessorCredential } from "@/server/issuer-eddsa";
import { hashAssetIdentifier, proveOwnership } from "@/lib/ownership-credential";
import { assessorCommitment, generateAssessorSecret, hashLicence, proveAssessorCredential } from "@/lib/assessor-credential";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { ACCEPT_WINDOW_SECONDS, REPORT_WINDOW_SECONDS, jobMarketAbi } from "@/lib/job-market";
import { mockEurcAbi } from "@/lib/meurc";
import { foundryArtifact, offsetJobIds, startAnvil } from "./helpers/anvil";

// Stub external services at the adapter seam only.
const sent: { to: string; subject: string; text: string }[] = [];
vi.mock("@/server/adapters/resend", () => ({
  sendEmail: vi.fn(async (email: { to: string; subject: string; text: string }) => {
    sent.push(email);
  }),
}));
// Job location: Zagreb centre.
vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async () => ({ lat: 45.8128, lon: 15.9452 })),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
// Fresh wallets: Anvil #0-#5 are shared with other suites running against the same database.
const CLIENT = privateKeyToAccount(generatePrivateKey());
const MATCHER_KEY = generatePrivateKey();
const MATCHER = privateKeyToAccount(MATCHER_KEY);
const KEYS = { ISSUER: "0x" + "33".repeat(32), REGISTRY: "0x" + "44".repeat(32) };
const OWNERSHIP_ARTIFACTS = {
  wasm: path.resolve("public/circuits/ownershipCredential.wasm"),
  zkey: path.resolve("public/circuits/ownershipCredential.zkey"),
};
const ASSESSOR_ARTIFACTS = {
  wasm: path.resolve("public/circuits/assessorCredential.wasm"),
  zkey: path.resolve("public/circuits/assessorCredential.zkey"),
};
const RUN = Date.now().toString(36);

interface TestAssessor {
  account: PrivateKeyAccount;
  email: string;
  latitude: number;
  longitude: number;
  categories: number;
  onChain: boolean;
  token?: string;
}
const assessor = (latitude: number, longitude: number, categories = 0b1, onChain = true): TestAssessor => {
  const account = privateKeyToAccount(generatePrivateKey());
  return { account, email: `${account.address.toLowerCase()}@example.hr`, latitude, longitude, categories, onChain };
};
const NEAR = assessor(45.7125, 16.0758); // Velika Gorica, ~15 km
const MID = assessor(45.4929, 15.5553); // Karlovac, ~47 km
const FAR = assessor(43.5081, 16.4402); // Split, ~260 km
const WRONG_CATEGORY = assessor(45.8128, 15.9452, 0b10, false); // in Zagreb, but not certified for cars
const ASSESSORS = [NEAR, MID, FAR, WRONG_CATEGORY];

async function sessionToken(account: PrivateKeyAccount): Promise<string> {
  const { nonce, sessionId } = await createSiweNonceRecord();
  const { message } = buildSiweMessageParams({ address: account.address, chainId: 31337, nonce });
  const { token } = await verifySiweAndCreateSession({
    message,
    signature: await account.signMessage({ message }),
    expectedDomain: "localhost:3000",
    pendingSessionId: sessionId,
  });
  return token;
}

let anvil: Awaited<ReturnType<typeof startAnvil>>;
let jobMarket: `0x${string}`;
let registry: `0x${string}`;
let meurc: `0x${string}`;
let adminToken: string;
let clientToken: string;

async function deploy(contract: string, args: unknown[] = []): Promise<`0x${string}`> {
  const { abi, bytecode } = foundryArtifact(contract);
  const hash = await anvil.wallet(SUPER_ADMIN).deployContract({ abi, bytecode, args });
  return (await anvil.publicClient.waitForTransactionReceipt({ hash })).contractAddress!;
}

async function send(account: PrivateKeyAccount, request: Record<string, unknown>) {
  const hash = await anvil.wallet(account).writeContract({ chain: null, ...request } as never);
  const receipt = await anvil.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("transaction reverted");
  return { hash, receipt };
}

async function cleanup() {
  const wallets = ASSESSORS.map((a) => a.account.address);
  await prisma.jobInvite.deleteMany({ where: { assessorAddress: { in: wallets } } });
  const jobs = await prisma.job.findMany({ where: { clientAddress: CLIENT.address } });
  await prisma.jobWave.deleteMany({ where: { onChainJobId: { in: jobs.map((j) => j.onChainJobId) } } });
  await prisma.job.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.ownershipCredential.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.assessor.deleteMany({ where: { walletAddress: { in: wallets } } });
}

/** Registers the Assessor on chain with a real Groth16 proof and stores its approved, active row. */
async function register(a: TestAssessor, registry: `0x${string}`) {
  await anvil.publicClient.request({ method: "anvil_setBalance" as never, params: [a.account.address, "0x56BC75E2D63100000"] as never });
  const assessorSecret = generateAssessorSecret();
  const commitment = await assessorCommitment(assessorSecret);
  if (a.onChain) {
    const credential = await signAssessorCredential(
      {
        name: "Procjenitelj",
        categories: a.categories,
        expiry: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
        licenceHash: await hashLicence(`HR-${a.account.address}`),
        assessorCommitment: commitment,
      },
      KEYS.ISSUER
    );
    const { timestamp } = await anvil.publicClient.getBlock();
    const proof = await proveAssessorCredential({ ...credential, assessorSecret }, a.account.address, Number(timestamp), ASSESSOR_ARTIFACTS);
    await send(a.account, {
      address: registry,
      abi: assessorRegistryAbi,
      functionName: "register",
      args: [
        {
          nullifier: BigInt(proof.nullifier),
          name: BigInt(proof.publicSignals[3]),
          categories: BigInt(a.categories),
          expiry: BigInt(credential.expiry),
          timestamp,
          ...proof.calldata,
        },
      ],
    });
  }
  await prisma.assessor.create({
    data: {
      walletAddress: a.account.address,
      commitmentHash: commitment,
      name: "Procjenitelj",
      email: a.email,
      phone: "+385 91 000 0000",
      baseLocation: "Hrvatska",
      latitude: a.latitude,
      longitude: a.longitude,
      categories: a.categories,
      active: true,
      registeredAt: new Date(),
    },
  });
  a.token = await sessionToken(a.account);
}

/** Posts a car Job (category 0) on chain as the Client and records it; returns the on-chain jobId. */
async function postJob(): Promise<number> {
  const { credential } = await issueOwnershipCredential(adminToken, {
    clientAddress: CLIENT.address,
    category: 0,
    vinHash: await hashAssetIdentifier(`WVWZZZ1JZ${RUN}`),
    expiry: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
  });
  const block = await anvil.publicClient.getBlock();
  const proof = await proveOwnership(credential, CLIENT.address, Number(block.timestamp), OWNERSHIP_ARTIFACTS);
  await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "faucet" });
  await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "approve", args: [jobMarket, 100_000_000n] });
  const { hash, receipt } = await send(CLIENT, {
    address: jobMarket,
    abi: jobMarketAbi,
    functionName: "postJob",
    args: [0, BigInt(proof.vehicleCommitment), zeroHash, "bafyjob", "Sudar na raskrizju", { timestamp: block.timestamp, ...proof.calldata }],
  });
  const [posted] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: receipt.logs });
  await recordPostedJob(clientToken, { txHash: hash, location: "Ilica 242, Zagreb", descriptionKey: "A".repeat(43) + "=" });
  return Number(posted.args.jobId);
}

const onChainJob = (jobId: number) =>
  anvil.publicClient.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "getJob", args: [BigInt(jobId)] });
const rootOf = (jobId: number, invited: TestAssessor[]) =>
  StandardMerkleTree.of(invited.map((a) => [BigInt(jobId), a.account.address]), ["uint256", "address"]).root;
const later = (seconds: number) => new Date(Date.now() + seconds * 1000);
/** Emails sent to this suite's Assessors since `from`. */
const emailsSince = (from: number) => sent.slice(from).map((e) => e.to);

beforeAll(async () => {
  anvil = await startAnvil();
  meurc = await deploy("MockEURC");
  const issuer = await getIssuerPublicKey(KEYS.ISSUER);
  registry = await deploy("AssessorRegistry", [
    await deploy("AssessorCredentialVerifier"),
    BigInt(issuer.ax),
    BigInt(issuer.ay),
    SUPER_ADMIN.address,
  ]);
  const registryKey = await getRegistryPublicKey(KEYS.REGISTRY);
  jobMarket = await deploy("JobMarket", [
    meurc,
    await deploy("OwnershipCredentialVerifier"),
    registry,
    BigInt(registryKey.ax),
    BigInt(registryKey.ay),
    SUPER_ADMIN.address,
    SUPER_ADMIN.address,
  ]);
  await offsetJobIds(anvil, jobMarket);
  const { abi } = foundryArtifact("JobMarket");
  const matcherRole = await anvil.publicClient.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "MATCHER" });
  await send(SUPER_ADMIN, { address: jobMarket, abi, functionName: "grantRole", args: [matcherRole, MATCHER.address] });
  // `reclaimMissed` records the missed Job on the AssessorRegistry.
  const registryAbi = foundryArtifact("AssessorRegistry").abi;
  const jobMarketRole = await anvil.publicClient.readContract({ address: registry, abi: registryAbi, functionName: "JOB_MARKET" });
  await send(SUPER_ADMIN, { address: registry, abi: registryAbi, functionName: "grantRole", args: [jobMarketRole, jobMarket] });
  for (const account of [CLIENT, MATCHER]) {
    await anvil.publicClient.request({ method: "anvil_setBalance" as never, params: [account.address, "0x56BC75E2D63100000"] as never });
  }

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("JOB_MARKET_ADDRESS", jobMarket);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", registry);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", KEYS.REGISTRY);
  vi.stubEnv("MATCHER_PRIVATE_KEY", MATCHER_KEY);
  vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "60");
  vi.stubEnv("APP_URL", "https://veles.test");

  await cleanup();
  adminToken = await sessionToken(SUPER_ADMIN);
  clientToken = await sessionToken(CLIENT);
  for (const a of ASSESSORS) await register(a, registry);
}, 120_000);

afterAll(async () => {
  anvil?.stop();
  await cleanup();
  vi.unstubAllEnvs();
});

describe("Matcher waves", () => {
  let jobId: number;

  it("publishes Wave 1 (<= 20 km) when the Job is recorded and emails only the newly invited Assessor", async () => {
    const from = sent.length;
    jobId = await postJob();

    const job = await onChainJob(jobId);
    expect(job.inviteRoot).toBe(rootOf(jobId, [NEAR]));
    expect(job.openToAll).toBe(false);
    expect(emailsSince(from)).toEqual([NEAR.email]);

    const [email] = sent.slice(from);
    expect(email.text).toContain("Osobni automobil");
    expect(email.text).toContain("Sudar na raskrizju");
    expect(email.text).toContain("15 km");
    expect(email.text).toContain("90"); // 90% of 100 mEURC
    expect(email.text).toContain(`https://veles.test/assessor/offers?job=${jobId}`);
  });

  it("does not publish a new wave before the wave window elapses", async () => {
    const from = sent.length;
    expect(await advanceJobWaves(jobId, later(30))).toMatchObject({ wave: 1, published: false });
    expect((await onChainJob(jobId)).inviteRoot).toBe(rootOf(jobId, [NEAR]));
    expect(emailsSince(from)).toEqual([]);
  });

  it("publishes a cumulative Wave 2 root (<= 50 km) and emails only the new invitee", async () => {
    const from = sent.length;
    expect(await advanceJobWaves(jobId, later(61))).toMatchObject({ wave: 2, published: true });
    const job = await onChainJob(jobId);
    expect(job.inviteRoot).toBe(rootOf(jobId, [NEAR, MID]));
    expect(job.openToAll).toBe(false);
    expect(emailsSince(from)).toEqual([MID.email]);
    // Repeat call in the same window is a no-op.
    expect(await advanceJobWaves(jobId, later(62))).toMatchObject({ wave: 2, published: false });
  });

  it("opens Wave 3 to every eligible Assessor, emailing only those not yet invited", async () => {
    const from = sent.length;
    expect(await advanceJobWaves(jobId, later(122))).toMatchObject({ wave: 3, published: true });
    expect((await onChainJob(jobId)).openToAll).toBe(true);
    expect(emailsSince(from)).toEqual([FAR.email]);
    expect(await advanceJobWaves(jobId, later(300))).toMatchObject({ wave: 3, published: false });
    expect(sent.map((e) => e.to)).not.toContain(WRONG_CATEGORY.email);
  });
});

describe("Assessor offers", () => {
  it("serves a Merkle proof that passes acceptJob, and an Assigned Job no longer advances", async () => {
    const jobId = await postJob();
    await advanceJobWaves(jobId, later(61));

    expect((await listAssessorOffers(FAR.token)).map((o) => o.onChainJobId)).not.toContain(jobId);
    const offer = (await listAssessorOffers(MID.token)).find((o) => o.onChainJobId === jobId);
    expect(offer).toMatchObject({ wave: 2, openToAll: false, categoryLabel: "Osobni automobil", netPayout: "90000000" });
    expect(offer!.distanceKm).toBeCloseTo(47, 0);
    expect(offer!.acceptDeadline).toBe(Number((await onChainJob(jobId)).acceptDeadline));

    await send(MID.account, { address: jobMarket, abi: jobMarketAbi, functionName: "acceptJob", args: [BigInt(jobId), offer!.proof] });
    expect((await onChainJob(jobId)).assessor).toBe(MID.account.address);

    const from = sent.length;
    expect(await advanceJobWaves(jobId, later(122))).toMatchObject({ wave: 2, published: false, status: "ASSIGNED" });
    expect(emailsSince(from)).toEqual([]);
    expect((await listAssessorOffers(NEAR.token)).map((o) => o.onChainJobId)).not.toContain(jobId);
  });

  it("lets only the Job's Client or an invited Assessor trigger the Matcher", async () => {
    const jobId = await postJob();
    const stranger = await sessionToken(privateKeyToAccount(generatePrivateKey()));
    await expect(advanceJobWavesAsParticipant(stranger, jobId)).rejects.toMatchObject({ status: 403 });
    await expect(advanceJobWavesAsParticipant(MID.token, jobId)).rejects.toMatchObject({ status: 403 });
    await expect(advanceJobWavesAsParticipant(clientToken, 999_999_999)).rejects.toMatchObject({ status: 404 });
    expect(await advanceJobWavesAsParticipant(clientToken, jobId)).toMatchObject({ wave: 1, published: false });
    expect(await advanceJobWavesAsParticipant(NEAR.token, jobId)).toMatchObject({ wave: 1, published: false });
  });

  it("does not advance a Cancelled Job", async () => {
    const jobId = await postJob();
    await send(CLIENT, { address: jobMarket, abi: jobMarketAbi, functionName: "cancelJob", args: [BigInt(jobId)] });
    expect(await advanceJobWaves(jobId, later(61))).toMatchObject({ wave: 1, published: false, status: "CANCELLED" });
    expect((await onChainJob(jobId)).inviteRoot).toBe(rootOf(jobId, [NEAR]));
  });
});

describe("Request-driven wave advancement", () => {
  it("mirrors JobMarket.ACCEPT_WINDOW", async () => {
    const window = await anvil.publicClient.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "ACCEPT_WINDOW" });
    expect(window).toBe(BigInt(ACCEPT_WINDOW_SECONDS));
  });

  it("advances a stalled Job from any eligible Assessor's offers page until it opens to all", async () => {
    const jobId = await postJob(); // Wave 1 invites NEAR only; the Client never opens the Job page.
    vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "0");
    try {
      expect((await listAssessorOffers(FAR.token)).map((o) => o.onChainJobId)).not.toContain(jobId); // Wave 2
      const offer = (await listAssessorOffers(FAR.token)).find((o) => o.onChainJobId === jobId); // Wave 3
      expect(offer).toMatchObject({ wave: 3, openToAll: true });
      expect((await onChainJob(jobId)).openToAll).toBe(true);
    } finally {
      vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "60");
    }
  });

  it("offers an open-to-all Job to an Assessor who registered after Wave 3", async () => {
    const jobId = await postJob();
    await advanceJobWaves(jobId, later(61));
    await advanceJobWaves(jobId, later(122));
    const late = assessor(43.5081, 16.4402); // Split
    ASSESSORS.push(late);
    await register(late, registry);

    const offer = (await listAssessorOffers(late.token)).find((o) => o.onChainJobId === jobId);
    expect(offer).toMatchObject({ wave: 3, openToAll: true, netPayout: "90000000" });
    expect(offer!.distanceKm).toBeGreaterThan(200);
    expect((await listAssessorOffers(WRONG_CATEGORY.token)).map((o) => o.onChainJobId)).not.toContain(jobId);

    await send(late.account, { address: jobMarket, abi: jobMarketAbi, functionName: "acceptJob", args: [BigInt(jobId), offer!.proof] });
    expect((await onChainJob(jobId)).assessor).toBe(late.account.address);
  });
});

// Last: it moves Anvil time past the report window.
describe("Reopened Job", () => {
  it("restarts the Matcher at Wave 1 after reclaimMissed(jobId, true)", async () => {
    const jobId = await postJob();
    await advanceJobWaves(jobId, later(61));
    await advanceJobWaves(jobId, later(122)); // Wave 3: open to all
    await send(FAR.account, { address: jobMarket, abi: jobMarketAbi, functionName: "acceptJob", args: [BigInt(jobId), []] });
    expect(await advanceJobWaves(jobId)).toMatchObject({ status: "ASSIGNED", published: false });

    await anvil.publicClient.request({ method: "evm_increaseTime", params: [REPORT_WINDOW_SECONDS + 1] } as never);
    await send(CLIENT, { address: jobMarket, abi: jobMarketAbi, functionName: "reclaimMissed", args: [BigInt(jobId), true] });

    const from = sent.length;
    expect(await advanceJobWaves(jobId)).toMatchObject({ wave: 1, published: true, status: "OPEN" });
    const job = await onChainJob(jobId);
    expect(job.inviteRoot).toBe(rootOf(jobId, [NEAR]));
    expect(job.openToAll).toBe(false);
    expect(emailsSince(from)).toEqual([NEAR.email]);
    expect(await prisma.job.findUniqueOrThrow({ where: { onChainJobId: jobId } })).toMatchObject({
      status: "OPEN",
      assessorAddress: null,
    });
    // The reopened Wave 1 window holds: no immediate Wave 2.
    expect(await advanceJobWaves(jobId, later(30))).toMatchObject({ wave: 1, published: false });
  });

  it("restarts at Wave 1 for a legacy row without acceptDeadline that missed the assignment", async () => {
    const jobId = await postJob();
    await advanceJobWaves(jobId, later(61));
    await advanceJobWaves(jobId, later(122));
    await send(FAR.account, { address: jobMarket, abi: jobMarketAbi, functionName: "acceptJob", args: [BigInt(jobId), []] });
    await anvil.publicClient.request({ method: "evm_increaseTime", params: [REPORT_WINDOW_SECONDS + 1] } as never);
    await send(CLIENT, { address: jobMarket, abi: jobMarketAbi, functionName: "reclaimMissed", args: [BigInt(jobId), true] });
    // A row from before `acceptDeadline` was mirrored, never synced after acceptJob.
    await prisma.job.update({ where: { onChainJobId: jobId }, data: { acceptDeadline: null, assessorAddress: null } });

    expect(await advanceJobWaves(jobId)).toMatchObject({ wave: 1, published: true, status: "OPEN" });
    expect((await onChainJob(jobId)).inviteRoot).toBe(rootOf(jobId, [NEAR]));
  });
});
