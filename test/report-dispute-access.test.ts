import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { keccak256, parseEventLogs, toHex, type Abi } from "viem";
import { prisma } from "@/server/db";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { issueOwnershipCredential, listClientOwnershipCredentials } from "@/server/registry";
import { approveAssessorApplication, getOwnAssessorApplication, submitAssessorApplication } from "@/server/assessors";
import { findClientJob, recordDisputeReason, recordPostedJob, recordSubmittedReport, syncJobStatus } from "@/server/jobs";
import { computeDisputeSplit } from "@/components/admin/logic";
import { JobAccessDeniedError, getJobSecrets, getReportSecrets, listDisputes } from "@/server/job-access";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { getRegistryPublicKey } from "@/server/registry-eddsa";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { assessorCommitment, generateAssessorSecret, proveAssessorCredential } from "@/lib/assessor-credential";
import { hashAssetIdentifier, proveOwnership } from "@/lib/ownership-credential";
import { REPORT_WINDOW_SECONDS, jobMarketAbi } from "@/lib/job-market";
import { mockEurcAbi } from "@/lib/meurc";
import { foundryArtifact, offsetJobIds, startAnvil } from "./helpers/anvil";

vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async () => ({ lat: 45.8128, lon: 15.9452 })),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
// Fresh wallets: other suites share the database in parallel.
const CLIENT = privateKeyToAccount(generatePrivateKey());
const OTHER_CLIENT = privateKeyToAccount(generatePrivateKey());
const ASSESSOR = privateKeyToAccount(generatePrivateKey());
const OTHER_ASSESSOR = privateKeyToAccount(generatePrivateKey());
const STRANGER = privateKeyToAccount(generatePrivateKey());
const ISSUER_KEY = "0x" + "33".repeat(32);
const REGISTRY_KEY = "0x" + "44".repeat(32);
const DESCRIPTION_KEY = "K".repeat(43) + "=";
const REPORT_KEY = "R".repeat(43) + "=";
const REPORT_HASH = keccak256(toHex("report ciphertext"));
const REPORT_CID = "bafyassessmentreport";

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
const tokens = { admin: "", client: "", otherClient: "", assessor: "", other: "", stranger: "" };
const wallets = [CLIENT.address, OTHER_CLIENT.address, ASSESSOR.address, OTHER_ASSESSOR.address, STRANGER.address];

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

/** Posts a car Job as the Client, opens it to all and lets ASSESSOR accept it. Returns the jobId. */
async function postAssignedJob(): Promise<number> {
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
  await recordPostedJob(tokens.client, { txHash: receipt.transactionHash, location: "Ilica 242, Zagreb", descriptionKey: DESCRIPTION_KEY });
  await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "publishWave", [args.jobId, `0x${"00".repeat(32)}`, true]);
  await send(ASSESSOR, jobMarket, jobMarketAbi, "acceptJob", [args.jobId, []]);
  return Number(args.jobId);
}

const submitReport = (jobId: number) =>
  send(ASSESSOR, jobMarket, jobMarketAbi, "submitReport", [BigInt(jobId), REPORT_HASH, REPORT_CID]);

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
  // The Super Admin account acts as Matcher here so the suite does not depend on the Matcher.
  await send(SUPER_ADMIN, jobMarket, abi, "grantRole", [matcherRole, SUPER_ADMIN.address]);
  // JobMarket records completed, disputed and missed Jobs on the AssessorRegistry.
  const registryAbi = foundryArtifact("AssessorRegistry").abi;
  const jobMarketRole = await anvil.publicClient.readContract({ address: registry, abi: registryAbi, functionName: "JOB_MARKET" });
  await send(SUPER_ADMIN, registry, registryAbi, "grantRole", [jobMarketRole, jobMarket]);

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("JOB_MARKET_ADDRESS", jobMarket);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", registry);
  vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_KEY);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_KEY);

  tokens.admin = await sessionToken(SUPER_ADMIN);
  tokens.client = await sessionToken(CLIENT);
  tokens.otherClient = await sessionToken(OTHER_CLIENT);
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

describe("recordSubmittedReport", () => {
  let jobId: number;
  let txHash: `0x${string}`;

  it("rejects a receipt without ReportSubmitted for the Job, or from another session", async () => {
    jobId = await postAssignedJob();
    const accepted = (await prisma.job.findUniqueOrThrow({ where: { onChainJobId: jobId } })).txHash as `0x${string}`;
    // postJob receipt: no ReportSubmitted event.
    await expect(recordSubmittedReport(tokens.assessor, jobId, accepted, REPORT_KEY)).rejects.toThrow(/ReportSubmitted/);

    txHash = (await submitReport(jobId)).transactionHash;
    // Real receipt, but for another Job id.
    await expect(recordSubmittedReport(tokens.assessor, jobId + 1, txHash, REPORT_KEY)).rejects.toThrow(/ReportSubmitted/);
    // Real receipt, but the session is not the Job's Assessor.
    for (const token of [tokens.other, tokens.client]) {
      await expect(recordSubmittedReport(token, jobId, txHash, REPORT_KEY)).rejects.toBeInstanceOf(JobAccessDeniedError);
    }
    await expect(recordSubmittedReport(null, jobId, txHash, REPORT_KEY)).rejects.toMatchObject({ status: 401 });
    await expect(recordSubmittedReport(tokens.assessor, jobId, txHash, "not-a-key")).rejects.toThrow(/AES-256/);
    expect(await prisma.job.findUniqueOrThrow({ where: { onChainJobId: jobId } })).toMatchObject({ reportKey: null });
  });

  it("stores the report key, CID and hash from a valid receipt", async () => {
    expect(await recordSubmittedReport(tokens.assessor, jobId, txHash, REPORT_KEY)).toEqual({
      onChainJobId: jobId,
      status: "REPORT_SUBMITTED",
    });
    expect(await prisma.job.findUniqueOrThrow({ where: { onChainJobId: jobId } })).toMatchObject({
      status: "REPORT_SUBMITTED",
      reportKey: REPORT_KEY,
      reportCid: REPORT_CID,
      reportHash: REPORT_HASH,
    });
  });
});

describe("Assessment Report and dispute access", () => {
  let jobId: number;

  it("denies the report key to everyone before the report is submitted", async () => {
    jobId = await postAssignedJob();
    for (const token of [tokens.client, tokens.admin, tokens.assessor]) {
      await expect(getReportSecrets(token, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    }
  });

  it("releases the report key and CID only to the Job's Client once submitted", async () => {
    const { transactionHash } = await submitReport(jobId);
    await recordSubmittedReport(tokens.assessor, jobId, transactionHash, REPORT_KEY);
    expect(await getReportSecrets(tokens.client, jobId)).toEqual({
      onChainJobId: jobId,
      reportCid: REPORT_CID,
      reportKey: REPORT_KEY,
      reportHash: REPORT_HASH,
      status: "REPORT_SUBMITTED",
    });
    for (const token of [tokens.assessor, tokens.other, tokens.otherClient, tokens.stranger, tokens.admin]) {
      await expect(getReportSecrets(token, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    }
    await expect(getReportSecrets(null, jobId)).rejects.toMatchObject({ status: 401 });
    // Not Disputed: the Super Admin cannot read the description key either.
    await expect(getJobSecrets(tokens.admin, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    await expect(recordDisputeReason(tokens.client, jobId, "Procjena je preniska")).rejects.toBeInstanceOf(JobAccessDeniedError);
  });

  it("records the dispute reason from the Job's Client only, after openDispute", async () => {
    await send(CLIENT, jobMarket, jobMarketAbi, "openDispute", [BigInt(jobId)]);
    for (const token of [tokens.assessor, tokens.otherClient, tokens.admin]) {
      await expect(recordDisputeReason(token, jobId, "Lažni razlog")).rejects.toBeInstanceOf(JobAccessDeniedError);
    }
    await expect(recordDisputeReason(null, jobId, "Lažni razlog")).rejects.toMatchObject({ status: 401 });
    expect(await recordDisputeReason(tokens.client, jobId, "  Procjena je preniska  ")).toEqual({
      onChainJobId: jobId,
      disputeReason: "Procjena je preniska",
    });
  });

  it("gives the Super Admin both keys and the dispute list while Disputed", async () => {
    // The dispute review needs the description, not the vehicle location.
    expect(await getJobSecrets(tokens.admin, jobId)).toMatchObject({
      descriptionKey: DESCRIPTION_KEY,
      status: "DISPUTED",
      location: null,
      latitude: null,
      longitude: null,
    });
    expect(await getReportSecrets(tokens.admin, jobId)).toMatchObject({ reportKey: REPORT_KEY, status: "DISPUTED" });
    expect(await getReportSecrets(tokens.client, jobId)).toMatchObject({ reportKey: REPORT_KEY });
    for (const token of [tokens.assessor, tokens.stranger]) {
      await expect(getReportSecrets(token, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    }

    const disputes = await listDisputes(tokens.admin);
    expect(disputes.find((d) => d.onChainJobId === jobId)).toEqual({
      onChainJobId: jobId,
      clientAddress: CLIENT.address,
      assessorAddress: ASSESSOR.address,
      price: "100000000",
      disputeReason: "Procjena je preniska",
      descriptionCid: "bafyjobdescription",
      reportCid: REPORT_CID,
    });
    for (const token of [tokens.client, tokens.assessor, tokens.stranger]) {
      await expect(listDisputes(token)).rejects.toBeInstanceOf(JobAccessDeniedError);
    }
    await expect(listDisputes(null)).rejects.toMatchObject({ status: 401 });
  });

  it("closes Super Admin access once the dispute is resolved; the Client keeps the report", async () => {
    // The UI split for 65 % to the Assessor must match the JobCompleted payout on chain.
    const split = computeDisputeSplit(100n * 10n ** 6n, 65, 1000);
    const receipt = await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "resolveDispute", [BigInt(jobId), split.assessorBps]);
    const [{ args }] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobCompleted", logs: receipt.logs });
    expect(args).toMatchObject({ assessorPayout: 58_500_000n, fee: 6_500_000n, clientRefund: 35_000_000n });
    expect([split.assessorNet, split.platformFee, split.clientRefund]).toEqual([args.assessorPayout, args.fee, args.clientRefund]);
    expect(await syncJobStatus(tokens.admin, jobId)).toBe("COMPLETED");
    await expect(getJobSecrets(tokens.admin, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    await expect(getReportSecrets(tokens.admin, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
    expect(await getReportSecrets(tokens.client, jobId)).toMatchObject({ reportKey: REPORT_KEY, status: "COMPLETED" });
    expect((await listDisputes(tokens.admin)).map((d) => d.onChainJobId)).not.toContain(jobId);
  });
});

describe("Client Job page after acceptJob", () => {
  it("shows the Assessment Report, the dispute, its split and every JobMarket transaction", async () => {
    const jobId = await postAssignedJob();
    const submitted = await submitReport(jobId);
    await recordSubmittedReport(tokens.assessor, jobId, submitted.transactionHash, REPORT_KEY);
    const { timestamp } = await anvil.publicClient.getBlock({ blockHash: submitted.blockHash });
    expect(await findClientJob(tokens.client, String(jobId))).toMatchObject({
      status: "Izvještaj predan",
      report: { txHash: submitted.transactionHash, submittedAt: Number(timestamp) },
    });

    await send(CLIENT, jobMarket, jobMarketAbi, "openDispute", [BigInt(jobId)]);
    await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "resolveDispute", [BigInt(jobId), 5_000]);
    const job = await findClientJob(tokens.client, String(jobId));
    expect(job).toMatchObject({ status: "Završen", settlement: { assessorPayout: 45, fee: 5, clientRefund: 50 } });
    expect(job!.transactions.map((t) => t.method)).toEqual([
      "postJob",
      "acceptJob",
      "submitReport",
      "openDispute",
      "resolveDispute",
    ]);
  });

  it("offers reclaimMissed from the reportDeadline and shows the full refund", async () => {
    const jobId = await postAssignedJob();
    const assigned = await findClientJob(tokens.client, String(jobId));
    const { timestamp } = await anvil.publicClient.getBlock();
    expect(assigned).toMatchObject({ status: "Dodijeljen" });
    expect(assigned!.reportDeadline).toBeGreaterThan(Number(timestamp));

    await anvil.publicClient.request({ method: "evm_increaseTime", params: [REPORT_WINDOW_SECONDS + 1] } as never);
    await send(CLIENT, jobMarket, jobMarketAbi, "reclaimMissed", [BigInt(jobId), false]);
    const job = await findClientJob(tokens.client, String(jobId));
    expect(job).toMatchObject({ status: "Otkazan" });
    expect(job!.transactions.map((t) => t.method)).toEqual(["postJob", "acceptJob", "reclaimMissed"]);
  });
});
