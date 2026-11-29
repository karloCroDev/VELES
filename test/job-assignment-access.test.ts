import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { keccak256, parseEventLogs, toHex, type Abi } from "viem";
import { prisma } from "@/server/db";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { issueOwnershipCredential, listClientOwnershipCredentials } from "@/server/registry";
import {
  approveAssessorApplication,
  getOwnAssessorApplication,
  submitAssessorApplication,
} from "@/server/assessors";
import { findClientJob, listAssignedJobs, recordPostedJob, syncJobStatus } from "@/server/jobs";
import { JobAccessDeniedError, getAssignedAssessorContact, getJobSecrets } from "@/server/job-access";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { getRegistryPublicKey } from "@/server/registry-eddsa";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { assessorCommitment, generateAssessorSecret, proveAssessorCredential } from "@/lib/assessor-credential";
import { hashAssetIdentifier, proveOwnership } from "@/lib/ownership-credential";
import { jobMarketAbi } from "@/lib/job-market";
import { mockEurcAbi } from "@/lib/meurc";
import { foundryArtifact, offsetJobIds, startAnvil } from "./helpers/anvil";

vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async () => ({ lat: 45.8128, lon: 15.9452 })),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
// Fresh wallets: other suites share the database in parallel.
const CLIENT = privateKeyToAccount(generatePrivateKey());
const ASSESSOR = privateKeyToAccount(generatePrivateKey());
const OTHER_ASSESSOR = privateKeyToAccount(generatePrivateKey());
const STRANGER = privateKeyToAccount(generatePrivateKey());
const ISSUER_KEY = "0x" + "33".repeat(32);
const REGISTRY_KEY = "0x" + "44".repeat(32);
const DESCRIPTION_KEY = "K".repeat(43) + "=";
const LOCATION = "Ilica 242, Zagreb";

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
const tokens = { admin: "", client: "", assessor: "", other: "", stranger: "" };
const wallets = [CLIENT.address, ASSESSOR.address, OTHER_ASSESSOR.address, STRANGER.address];

async function deploy(contract: string, args: unknown[] = []): Promise<`0x${string}`> {
  const { abi, bytecode } = foundryArtifact(contract);
  const hash = await anvil.wallet(SUPER_ADMIN).deployContract({ abi, bytecode, args });
  return (await anvil.publicClient.waitForTransactionReceipt({ hash })).contractAddress!;
}

async function send(account: PrivateKeyAccount, address: `0x${string}`, abi: Abi, functionName: string, args: readonly unknown[] = []) {
  const hash = await anvil.wallet(account).writeContract({ address, abi, functionName, args, chain: null } as never);
  const receipt = await anvil.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
  return receipt;
}

async function cleanup() {
  await prisma.job.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.ownershipCredential.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.assessorApplication.deleteMany({ where: { walletAddress: { in: wallets } } });
  await prisma.assessor.deleteMany({ where: { walletAddress: { in: wallets } } });
}

/** Applies, gets approved by the Super Admin and registers on AssessorRegistry with a real proof. */
async function registerAssessor(account: PrivateKeyAccount, token: string, name: string) {
  const assessorSecret = generateAssessorSecret();
  const application = await submitAssessorApplication(token, {
    name,
    email: `${name.split(" ")[0].toLowerCase()}@example.hr`,
    phone: "+385 91 123 4567",
    baseLocation: "Ilica 1, Zagreb",
    categories: 0b1,
    licenceNumber: `HR-PROC-${account.address.slice(2, 10)}`,
    licenceCid: "bafylicence0",
    licenceKey: "A".repeat(43) + "=",
    assessorCommitment: await assessorCommitment(assessorSecret),
  });
  await approveAssessorApplication(tokens.admin, { applicationId: application.id });
  const credential = (await getOwnAssessorApplication(token))!.credential!;
  const { timestamp } = await anvil.publicClient.getBlock();
  const proof = await proveAssessorCredential({ ...credential, assessorSecret }, account.address, Number(timestamp), {
    wasm: path.resolve("public/circuits/assessorCredential.wasm"),
    zkey: path.resolve("public/circuits/assessorCredential.zkey"),
  });
  await send(account, registry, assessorRegistryAbi, "register", [
    {
      nullifier: BigInt(proof.nullifier),
      name: BigInt(proof.publicSignals[3]),
      categories: BigInt(credential.categories),
      expiry: BigInt(credential.expiry),
      timestamp,
      ...proof.calldata,
    },
  ]);
}

/** Posts a car Job as the Client with a real ownership proof and records it. Returns the jobId. */
async function postJob(): Promise<bigint> {
  const [credential] = await listClientOwnershipCredentials(tokens.client);
  const block = await anvil.publicClient.getBlock();
  const proof = await proveOwnership(credential.credential, CLIENT.address, Number(block.timestamp), {
    wasm: path.resolve("public/circuits/ownershipCredential.wasm"),
    zkey: path.resolve("public/circuits/ownershipCredential.zkey"),
  });
  await send(CLIENT, meurc, mockEurcAbi, "faucet");
  await send(CLIENT, meurc, mockEurcAbi, "approve", [jobMarket, 100n * 10n ** 6n]);
  const receipt = await send(CLIENT, jobMarket, jobMarketAbi, "postJob", [
    0,
    BigInt(proof.vehicleCommitment),
    keccak256(toHex("ciphertext")),
    "bafyjobdescription",
    "Sudar na raskrizju",
    { timestamp: block.timestamp, ...proof.calldata },
  ]);
  const [{ args }] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: receipt.logs });
  await recordPostedJob(tokens.client, { txHash: receipt.transactionHash, location: LOCATION, descriptionKey: DESCRIPTION_KEY });
  return args.jobId;
}

beforeAll(async () => {
  anvil = await startAnvil();
  for (const address of wallets) {
    await anvil.publicClient.request({ method: "anvil_setBalance", params: [address, toHex(10n ** 20n)] } as never);
  }
  const issuer = await getIssuerPublicKey(ISSUER_KEY);
  const registryKey = await getRegistryPublicKey(REGISTRY_KEY);
  meurc = await deploy("MockEURC");
  registry = await deploy("AssessorRegistry", [
    await deploy("AssessorCredentialVerifier"),
    BigInt(issuer.ax),
    BigInt(issuer.ay),
    SUPER_ADMIN.address,
  ]);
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
  // The Super Admin account acts as Matcher here so the suite does not depend on the Matcher (#18).
  await send(SUPER_ADMIN, jobMarket, abi, "grantRole", [matcherRole, SUPER_ADMIN.address]);

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("JOB_MARKET_ADDRESS", jobMarket);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", registry);
  vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_KEY);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_KEY);

  tokens.admin = await sessionToken(SUPER_ADMIN);
  tokens.client = await sessionToken(CLIENT);
  tokens.assessor = await sessionToken(ASSESSOR);
  tokens.other = await sessionToken(OTHER_ASSESSOR);
  tokens.stranger = await sessionToken(STRANGER);

  await registerAssessor(ASSESSOR, tokens.assessor, "Ivan Horvat");
  await registerAssessor(OTHER_ASSESSOR, tokens.other, "Ana Kovac");
  await issueOwnershipCredential(tokens.admin, {
    clientAddress: CLIENT.address,
    category: 0,
    vinHash: await hashAssetIdentifier("WVWZZZ1JZXW000019"),
    expiry: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
  });
}, 120_000);

afterAll(async () => {
  anvil?.stop();
  await cleanup();
  vi.unstubAllEnvs();
});

const everyone = () => [tokens.client, tokens.assessor, tokens.other, tokens.stranger];

describe("Job secrets and Assessor contact after assignment", () => {
  let jobId: number;

  it("denies location, key and contact to everyone while the Job is Open", async () => {
    jobId = Number(await postJob());
    await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "publishWave", [BigInt(jobId), `0x${"00".repeat(32)}`, true]);
    for (const token of everyone()) {
      await expect(getJobSecrets(token, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
      await expect(getAssignedAssessorContact(token, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    }
    await expect(getJobSecrets(null, jobId)).rejects.toMatchObject({ status: 401 });
    const { timestamp } = await anvil.publicClient.getBlock();
    expect(await findClientJob(tokens.client, String(jobId))).toMatchObject({ status: "Otvoren", wave: 0 });
    expect((await findClientJob(tokens.client, String(jobId)))!.acceptDeadline).toBeGreaterThan(Number(timestamp));
  });

  it("syncs acceptJob to ASSIGNED with the Assessor address", async () => {
    await send(ASSESSOR, jobMarket, jobMarketAbi, "acceptJob", [BigInt(jobId), []]);
    // The Client Job page reads the on-chain status itself, before anyone calls syncJobStatus.
    expect((await findClientJob(tokens.client, String(jobId)))?.status).toBe("Dodijeljen");
    expect(await syncJobStatus(tokens.stranger, jobId)).toBe("ASSIGNED");
    expect(await prisma.job.findUniqueOrThrow({ where: { onChainJobId: jobId } })).toMatchObject({
      status: "ASSIGNED",
      assessorAddress: ASSESSOR.address,
    });
  });

  it("releases location and description key only to the assigned Assessor", async () => {
    expect(await getJobSecrets(tokens.assessor, jobId)).toEqual({
      onChainJobId: jobId,
      location: LOCATION,
      latitude: 45.8128,
      longitude: 15.9452,
      descriptionCid: "bafyjobdescription",
      descriptionKey: DESCRIPTION_KEY,
      category: 0,
      publicSummary: "Sudar na raskrizju",
      price: "100000000",
      status: "ASSIGNED",
    });
    for (const token of [tokens.client, tokens.other, tokens.stranger]) {
      await expect(getJobSecrets(token, jobId)).rejects.toMatchObject({ status: 403 });
    }
  });

  it("lists the Job among the assigned Assessor's active Jobs only", async () => {
    expect((await listAssignedJobs(tokens.assessor)).map((j) => j.onChainJobId)).toContain(jobId);
    expect((await listAssignedJobs(tokens.other)).map((j) => j.onChainJobId)).not.toContain(jobId);
    await expect(listAssignedJobs(null)).rejects.toMatchObject({ status: 401 });
  });

  it("releases the Assessor contact only to the Job's Client", async () => {
    expect(await getAssignedAssessorContact(tokens.client, jobId)).toEqual({
      walletAddress: ASSESSOR.address,
      name: "Ivan Horvat",
      email: "ivan@example.hr",
      phone: "+385 91 123 4567",
    });
    for (const token of [tokens.assessor, tokens.other, tokens.stranger]) {
      await expect(getAssignedAssessorContact(token, jobId)).rejects.toMatchObject({ status: 403 });
    }
  });

  it("returns 404 for an unknown Job", async () => {
    await expect(getJobSecrets(tokens.assessor, 999_999)).rejects.toMatchObject({ status: 404 });
  });
});

describe("Expired Job", () => {
  it("syncs expireJob to EXPIRED and keeps secrets and contact closed", async () => {
    const jobId = Number(await postJob());
    await anvil.publicClient.request({ method: "evm_increaseTime", params: [6 * 60] } as never);
    await send(STRANGER, jobMarket, jobMarketAbi, "expireJob", [BigInt(jobId)]);

    expect(await syncJobStatus(tokens.client, jobId)).toBe("EXPIRED");
    for (const token of everyone()) {
      await expect(getJobSecrets(token, jobId)).rejects.toMatchObject({ status: 403 });
      await expect(getAssignedAssessorContact(token, jobId)).rejects.toMatchObject({ status: 403 });
    }
  });
});
