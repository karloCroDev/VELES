import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { keccak256, parseEventLogs, toBytes, zeroHash } from "viem";
import { assessorCommitment, generateAssessorSecret, hashLicence, proveAssessorCredential } from "@/lib/assessor-credential";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { jobMarketAbi } from "@/lib/job-market";
import { mockEurcAbi } from "@/lib/meurc";
import { hashAssetIdentifier, proveOwnership } from "@/lib/ownership-credential";
import {
  readAllCategoryPrices,
  readPlatformConfig,
  readPlatformWindows,
  readPublicKeys,
} from "@/server/chain";
import { prisma } from "@/server/db";
import { getIssuerPublicKey, signAssessorCredential } from "@/server/issuer-eddsa";
import { findClientJob, recordPostedJob, recordSubmittedReport } from "@/server/jobs";
import { advanceJobWaves, listAssessorOffers } from "@/server/matcher";
import { issueOwnershipCredential } from "@/server/registry";
import { getRegistryPublicKey } from "@/server/registry-eddsa";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { foundryArtifact, offsetJobIds, startAnvil } from "./helpers/anvil";

const sentEmails: { to: string; subject: string; text: string }[] = [];
vi.mock("@/server/adapters/resend", () => ({
  sendEmail: vi.fn(async (email: { to: string; subject: string; text: string }) => {
    sentEmails.push(email);
  }),
}));
vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async () => ({ lat: 45.8128, lon: 15.9452 })),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const ALT_TREASURY = privateKeyToAccount(generatePrivateKey());
const CLIENT = privateKeyToAccount(generatePrivateKey());
const MATCHER_KEY = generatePrivateKey();
const MATCHER = privateKeyToAccount(MATCHER_KEY);
const NEAR_ASSESSOR = privateKeyToAccount(generatePrivateKey());
const MID_ASSESSOR = privateKeyToAccount(generatePrivateKey());
const ISSUER_KEY = "0x" + "55".repeat(32);
const REGISTRY_KEY = "0x" + "66".repeat(32);
const ALT_ISSUER_KEY = "0x" + "77".repeat(32);
const ALT_REGISTRY_KEY = "0x" + "88".repeat(32);
const OWNERSHIP_ARTIFACTS = {
  wasm: path.resolve("public/circuits/ownershipCredential.wasm"),
  zkey: path.resolve("public/circuits/ownershipCredential.zkey"),
};
const ASSESSOR_ARTIFACTS = {
  wasm: path.resolve("public/circuits/assessorCredential.wasm"),
  zkey: path.resolve("public/circuits/assessorCredential.zkey"),
};
const RUN = Date.now().toString(36);

let anvil: Awaited<ReturnType<typeof startAnvil>>;
let meurc: `0x${string}`;
let registry: `0x${string}`;
let jobMarket: `0x${string}`;
let initialIssuer: { ax: string; ay: string };
let initialRegistry: { ax: string; ay: string };
let adminToken: string;
let clientToken: string;
let nearToken: string;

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

async function registerAssessor(account: PrivateKeyAccount, latitude: number, longitude: number) {
  await anvil.publicClient.request({ method: "anvil_setBalance" as never, params: [account.address, "0x56BC75E2D63100000"] as never });
  const assessorSecret = generateAssessorSecret();
  const commitment = await assessorCommitment(assessorSecret);
  const credential = await signAssessorCredential(
    {
      name: "Procjenitelj",
      categories: 0b1,
      expiry: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
      licenceHash: await hashLicence(`HR-${account.address}`),
      assessorCommitment: commitment,
    },
    ISSUER_KEY
  );
  const { timestamp } = await anvil.publicClient.getBlock();
  const proof = await proveAssessorCredential({ ...credential, assessorSecret }, account.address, Number(timestamp), ASSESSOR_ARTIFACTS);
  await send(account, {
    address: registry,
    abi: assessorRegistryAbi,
    functionName: "register",
    args: [
      {
        nullifier: BigInt(proof.nullifier),
        name: BigInt(proof.publicSignals[3]),
        categories: BigInt(credential.categories),
        expiry: BigInt(credential.expiry),
        timestamp,
        ...proof.calldata,
      },
    ],
  });
  await prisma.assessor.create({
    data: {
      walletAddress: account.address,
      commitmentHash: commitment,
      name: "Procjenitelj",
      email: `${account.address.toLowerCase()}@example.hr`,
      phone: "+385 91 000 0000",
      baseLocation: "Hrvatska",
      latitude,
      longitude,
      categories: 0b1,
      active: true,
      registeredAt: new Date(),
    },
  });
  return sessionToken(account);
}

async function postJob(): Promise<{ jobId: number; txHash: `0x${string}`; blockNumber: bigint }> {
  const { credential } = await issueOwnershipCredential(adminToken, {
    clientAddress: CLIENT.address,
    category: 0,
    vinHash: await hashAssetIdentifier(`WVWZZZ1JZ${RUN}`),
    expiry: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
  });
  const block = await anvil.publicClient.getBlock();
  const proof = await proveOwnership(credential, CLIENT.address, Number(block.timestamp), OWNERSHIP_ARTIFACTS);
  const price = await anvil.publicClient.readContract({
    address: jobMarket,
    abi: jobMarketAbi,
    functionName: "categoryPrice",
    args: [0],
  });
  await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "faucet" });
  await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "approve", args: [jobMarket, price] });
  const { hash, receipt } = await send(CLIENT, {
    address: jobMarket,
    abi: jobMarketAbi,
    functionName: "postJob",
    args: [0, BigInt(proof.vehicleCommitment), zeroHash, "bafyjob", "Sudar na raskrizju", { timestamp: block.timestamp, ...proof.calldata }],
  });
  const [posted] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: receipt.logs });
  await recordPostedJob(clientToken, { txHash: hash, location: "Ilica 242, Zagreb", descriptionKey: "A".repeat(43) + "=" });
  return { jobId: Number(posted.args.jobId), txHash: hash, blockNumber: receipt.blockNumber };
}

async function cleanup() {
  const wallets = [NEAR_ASSESSOR.address, MID_ASSESSOR.address];
  await prisma.jobInvite.deleteMany({ where: { assessorAddress: { in: wallets } } });
  const jobs = await prisma.job.findMany({ where: { clientAddress: CLIENT.address } });
  await prisma.jobWave.deleteMany({ where: { onChainJobId: { in: jobs.map((j) => j.onChainJobId) } } });
  await prisma.job.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.ownershipCredential.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.assessor.deleteMany({ where: { walletAddress: { in: wallets } } });
}

beforeAll(async () => {
  anvil = await startAnvil();
  meurc = await deploy("MockEURC");
  initialIssuer = await getIssuerPublicKey(ISSUER_KEY);
  registry = await deploy("AssessorRegistry", [
    await deploy("AssessorCredentialVerifier"),
    BigInt(initialIssuer.ax),
    BigInt(initialIssuer.ay),
    SUPER_ADMIN.address,
  ]);
  initialRegistry = await getRegistryPublicKey(REGISTRY_KEY);
  jobMarket = await deploy("JobMarket", [
    meurc,
    await deploy("OwnershipCredentialVerifier"),
    registry,
    BigInt(initialRegistry.ax),
    BigInt(initialRegistry.ay),
    SUPER_ADMIN.address,
    SUPER_ADMIN.address,
  ]);
  await offsetJobIds(anvil, jobMarket);
  const { abi } = foundryArtifact("JobMarket");
  const matcherRole = await anvil.publicClient.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "MATCHER" });
  await send(SUPER_ADMIN, { address: jobMarket, abi, functionName: "grantRole", args: [matcherRole, MATCHER.address] });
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
  vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_KEY);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_KEY);
  vi.stubEnv("MATCHER_PRIVATE_KEY", MATCHER_KEY);
  vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "");

  await cleanup();
  adminToken = await sessionToken(SUPER_ADMIN);
  clientToken = await sessionToken(CLIENT);
  nearToken = await registerAssessor(NEAR_ASSESSOR, 45.7125, 16.0758); // ~15 km (Wave 1)
  await registerAssessor(MID_ASSESSOR, 45.4929, 15.5553); // ~47 km (Wave 2)
}, 120_000);

afterAll(async () => {
  anvil?.stop();
  await cleanup();
  vi.unstubAllEnvs();
});

describe("Dynamic on-chain configuration readers (src/server/chain.ts)", () => {
  it("reads default platform windows and reflects setWindows updates", async () => {
    expect(await readPlatformWindows()).toEqual({
      waveWindow: 60,
      acceptWindow: 300,
      reportWindow: 180,
      autoReleaseWindow: 120,
    });

    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setWindows",
      args: [900n, 86_400n, 432_000n, 259_200n],
    });

    expect(await readPlatformWindows()).toEqual({
      waveWindow: 900,
      acceptWindow: 86_400,
      reportWindow: 432_000,
      autoReleaseWindow: 259_200,
    });
  });

  it("reads full platform config (feeBps, treasury, windows) and reflects setFee updates", async () => {
    expect(await readPlatformConfig()).toEqual({
      feeBps: 1000,
      treasury: SUPER_ADMIN.address,
      waveWindow: 900,
      acceptWindow: 86_400,
      reportWindow: 432_000,
      autoReleaseWindow: 259_200,
    });

    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setFee",
      args: [500n, ALT_TREASURY.address],
    });

    expect(await readPlatformConfig()).toEqual({
      feeBps: 500,
      treasury: ALT_TREASURY.address,
      waveWindow: 900,
      acceptWindow: 86_400,
      reportWindow: 432_000,
      autoReleaseWindow: 259_200,
    });
  });

  it("reads all 14 category prices (bits 0-13) and reflects setCategoryPrices updates", async () => {
    const initial = await readAllCategoryPrices();
    expect(Object.keys(initial)).toHaveLength(ASSET_CATEGORIES.length);
    expect(initial[0]).toBe(100_000_000n);
    expect(initial[1]).toBe(80_000_000n);
    expect(initial[2]).toBe(200_000_000n);
    expect(initial[7]).toBe(300_000_000n);
    expect(initial[13]).toBe(300_000_000n);

    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setCategoryPrices",
      args: [
        [0, 7],
        [150_000_000n, 450_000_000n],
      ],
    });

    const updated = await readAllCategoryPrices();
    expect(updated[0]).toBe(150_000_000n);
    expect(updated[7]).toBe(450_000_000n);
    expect(updated[2]).toBe(200_000_000n);

    // Restore category 0 price to 100 mEURC for subsequent tests.
    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setCategoryPrice",
      args: [0, 100_000_000n],
    });
  });

  it("reads Issuer and Registry EdDSA public keys and reflects key rotation", async () => {
    expect(await readPublicKeys()).toEqual({
      issuerAx: BigInt(initialIssuer.ax),
      issuerAy: BigInt(initialIssuer.ay),
      registryAx: BigInt(initialRegistry.ax),
      registryAy: BigInt(initialRegistry.ay),
    });

    const altIssuer = await getIssuerPublicKey(ALT_ISSUER_KEY);
    const altRegistry = await getRegistryPublicKey(ALT_REGISTRY_KEY);

    await send(SUPER_ADMIN, {
      address: registry,
      abi: assessorRegistryAbi,
      functionName: "setIssuerPublicKey",
      args: [BigInt(altIssuer.ax), BigInt(altIssuer.ay)],
    });
    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setRegistryPublicKey",
      args: [BigInt(altRegistry.ax), BigInt(altRegistry.ay)],
    });

    expect(await readPublicKeys()).toEqual({
      issuerAx: BigInt(altIssuer.ax),
      issuerAy: BigInt(altIssuer.ay),
      registryAx: BigInt(altRegistry.ax),
      registryAy: BigInt(altRegistry.ay),
    });

    // Restore original keys for subsequent ZK proof tests.
    await send(SUPER_ADMIN, {
      address: registry,
      abi: assessorRegistryAbi,
      functionName: "setIssuerPublicKey",
      args: [BigInt(initialIssuer.ax), BigInt(initialIssuer.ay)],
    });
    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setRegistryPublicKey",
      args: [BigInt(initialRegistry.ax), BigInt(initialRegistry.ay)],
    });
  });
});

describe("Matcher dynamic on-chain configuration (src/server/matcher.ts)", () => {
  it("uses on-chain waveWindow unless MATCHER_WAVE_WINDOW_SECONDS override is set", async () => {
    await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setWindows",
      args: [180n, 86_400n, 432_000n, 259_200n],
    });
    vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "");

    const { jobId } = await postJob();
    const wave1 = await prisma.jobWave.findUniqueOrThrow({ where: { onChainJobId_wave: { onChainJobId: jobId, wave: 1 } } });

    // 90s is past the old hardcoded 60s default, but still inside the on-chain 180s waveWindow.
    expect(await advanceJobWaves(jobId, new Date(wave1.publishedAt.getTime() + 90_000))).toMatchObject({
      wave: 1,
      published: false,
    });
    // Past 180s advances to Wave 2.
    const t2 = new Date(wave1.publishedAt.getTime() + 181_000);
    expect(await advanceJobWaves(jobId, t2)).toMatchObject({ wave: 2, published: true });

    // Explicit env override ("0") bypasses the 180s on-chain waveWindow for fast tests.
    vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "0");
    try {
      expect(await advanceJobWaves(jobId, t2)).toMatchObject({ wave: 3, published: true });
    } finally {
      vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "");
    }
  });

  it("computes netPayout in offer emails and listAssessorOffers using live on-chain feeBps", async () => {
    // feeBps is currently 500 (5%) from the setFee test above.
    const emailStart = sentEmails.length;
    const { jobId } = await postJob();

    const wave1Email = sentEmails.slice(emailStart).find((e) => e.to === `${NEAR_ASSESSOR.address.toLowerCase()}@example.hr`);
    expect(wave1Email?.text).toContain("Neto zarada: 95 mEURC");

    const offers = await listAssessorOffers(nearToken);
    const offer = offers.find((o) => o.onChainJobId === jobId);
    expect(offer?.netPayout).toBe("95000000");
  });

  it("keeps open Jobs older than 5 minutes in listAssessorOffers when on-chain acceptWindow is 24 h", async () => {
    // On-chain acceptWindow is 86_400s (24 h).
    const { jobId } = await postJob();
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);

    // Case 1: mirrored acceptDeadline is in the future, even though createdAt > 5 min ago.
    await prisma.job.update({ where: { onChainJobId: jobId }, data: { createdAt: tenMinutesAgo } });
    expect((await listAssessorOffers(nearToken)).map((o) => o.onChainJobId)).toContain(jobId);

    // Case 2: legacy row with acceptDeadline: null and createdAt 10 min ago (within 24 h on-chain acceptWindow).
    await prisma.job.update({ where: { onChainJobId: jobId }, data: { createdAt: tenMinutesAgo, acceptDeadline: null } });
    expect((await listAssessorOffers(nearToken)).map((o) => o.onChainJobId)).toContain(jobId);
  });
});

/** Transparent JSON-RPC proxy in front of Anvil to observe `eth_getLogs` block bounds and simulate Sepolia RPC limits. */
async function startRpcSpyProxy(targetUrl: string) {
  const getLogsFromBlocks: string[] = [];
  let rejectGetLogs = false;

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const bodyText = Buffer.concat(chunks).toString("utf8");
    const parsed = JSON.parse(bodyText) as
      | { id: unknown; method: string; params?: unknown[] }
      | { id: unknown; method: string; params?: unknown[] }[];
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      if (item.method === "eth_getLogs") {
        const filter = (item.params?.[0] ?? {}) as { fromBlock?: string };
        getLogsFromBlocks.push(filter.fromBlock ?? "undefined");
      }
    }
    if (rejectGetLogs && items.some((item) => item.method === "eth_getLogs")) {
      res.writeHead(200, { "content-type": "application/json" });
      const payload = Array.isArray(parsed)
        ? items.map((item) => ({
            jsonrpc: "2.0",
            id: item.id,
            error: { code: -32602, message: "eth_getLogs is limited to a 10,000 block range" },
          }))
        : {
            jsonrpc: "2.0",
            id: items[0].id,
            error: { code: -32602, message: "eth_getLogs is limited to a 10,000 block range" },
          };
      res.end(JSON.stringify(payload));
      return;
    }

    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: bodyText,
    });
    res.writeHead(upstream.status, { "content-type": "application/json" });
    res.end(await upstream.text());
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    getLogsFromBlocks,
    setRejectGetLogs: (value: boolean) => {
      rejectGetLogs = value;
    },
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("Sepolia RPC readiness in findClientJob (src/server/jobs.ts)", () => {
  it("bounds eth_getLogs fromBlock to job.txHash block (or JOB_MARKET_DEPLOY_BLOCK), exposes autoReleaseWindow, and keeps job.report when eth_getLogs fails", async () => {
    const { jobId, blockNumber } = await postJob();
    expect(blockNumber).toBeGreaterThan(0n);

    // Near assessor accepts the Job and submits an Assessment Report.
    const offer = (await listAssessorOffers(nearToken)).find((o) => o.onChainJobId === jobId);
    expect(offer).toBeDefined();
    await send(NEAR_ASSESSOR, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "acceptJob",
      args: [BigInt(jobId), offer!.proof],
    });
    const reportHash = keccak256(toBytes("encrypted-report-payload"));
    const { hash: reportTxHash, receipt: reportReceipt } = await send(NEAR_ASSESSOR, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "submitReport",
      args: [BigInt(jobId), reportHash, "bafyreportcid"],
    });
    await recordSubmittedReport(nearToken, jobId, reportTxHash, "B".repeat(43) + "=");
    const { timestamp: reportSubmittedAt } = await anvil.publicClient.getBlock({ blockHash: reportReceipt.blockHash });

    const proxy = await startRpcSpyProxy(anvil.rpcUrl);
    vi.stubEnv("ANVIL_RPC_URL", proxy.url);
    try {
      // 1. Normal call: eth_getLogs must use job.txHash's blockNumber (never 0x0) and expose live feeBps & autoReleaseWindow.
      const loaded = await findClientJob(clientToken, String(jobId));
      expect(proxy.getLogsFromBlocks.length).toBeGreaterThan(0);
      expect(BigInt(proxy.getLogsFromBlocks.at(-1)!)).toBe(blockNumber);
      expect(loaded).toMatchObject({
        status: "Izvještaj predan",
        feeBps: 500,
        autoReleaseWindow: 259_200,
        report: {
          txHash: reportTxHash,
          submittedAt: Number(reportSubmittedAt),
        },
      });

      // 2. When JOB_MARKET_DEPLOY_BLOCK is configured and postTxHash receipt is unavailable, fallback uses JOB_MARKET_DEPLOY_BLOCK (never 0x0).
      const realTxHash = (await prisma.job.findUniqueOrThrow({ where: { onChainJobId: jobId } })).txHash;
      await prisma.job.update({
        where: { onChainJobId: jobId },
        data: { txHash: `0x${"f".repeat(64)}` },
      });
      vi.stubEnv("JOB_MARKET_DEPLOY_BLOCK", String(blockNumber));
      try {
        proxy.getLogsFromBlocks.length = 0;
        await findClientJob(clientToken, String(jobId));
        expect(proxy.getLogsFromBlocks.length).toBeGreaterThan(0);
        expect(BigInt(proxy.getLogsFromBlocks.at(-1)!)).toBe(blockNumber);
      } finally {
        vi.stubEnv("JOB_MARKET_DEPLOY_BLOCK", "");
        await prisma.job.update({ where: { onChainJobId: jobId }, data: { txHash: realTxHash } });
      }

      // 3. When eth_getLogs fails (e.g. Sepolia RPC range rejection), job.report must STILL be present when reportSubmittedAt > 0.
      proxy.setRejectGetLogs(true);
      const resilient = await findClientJob(clientToken, String(jobId));
      expect(resilient).toMatchObject({
        status: "Izvještaj predan",
        autoReleaseWindow: 259_200,
        report: {
          fileName: `Izvjestaj_procjene_${jobId}.pdf`,
          submittedAt: Number(reportSubmittedAt),
        },
      });
      expect(resilient?.report?.txHash).toBeUndefined();
    } finally {
      vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
      await proxy.stop();
    }
  });
});
