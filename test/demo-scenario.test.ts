import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { keccak256, parseEventLogs, toHex, zeroHash, type Abi } from "viem";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { decryptJobPayload, decryptReportPdf, encryptJobPayload } from "@/lib/job-encryption";
import { jobMarketAbi } from "@/lib/job-market";
import { mockEurcAbi } from "@/lib/meurc";
import { proveOwnership } from "@/lib/ownership-credential";
import { readPlatformConfig } from "@/server/chain";
import { prisma } from "@/server/db";
import {
  DEMO_ASSESSORS,
  DEMO_CLIENTS,
  DEMO_PLATFORM_PARAMS,
  cleanupDemoSeedData,
  seedDemoDataset,
  type SeedDemoResult,
} from "@/server/demo-seed";
import { JobAccessDeniedError, getJobSecrets, getReportSecrets } from "@/server/job-access";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { recordPostedJob, recordSubmittedReport } from "@/server/jobs";
import { advanceJobWaves, listAssessorOffers } from "@/server/matcher";
import { getRegistryPublicKey } from "@/server/registry-eddsa";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { foundryArtifact, offsetJobIds, startAnvil } from "./helpers/anvil";

// Stub ONLY external HTTP adapters (Resend, Nominatim); all chain, DB, ZK, EdDSA & AES-GCM ops are real.
const sentEmails: { to: string; subject: string; text: string }[] = [];
vi.mock("@/server/adapters/resend", () => ({
  sendEmail: vi.fn(async (email: { to: string; subject: string; text: string }) => {
    sentEmails.push(email);
  }),
}));

vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async (query: string) => {
    if (query.toLowerCase().includes("split")) {
      return { lat: DEMO_CLIENTS[1].latitude, lon: DEMO_CLIENTS[1].longitude };
    }
    return { lat: DEMO_CLIENTS[0].latitude, lon: DEMO_CLIENTS[0].longitude };
  }),
}));

// Fresh random wallets so this suite never collides with parallel suites or Anvil #0..#9 in shared PostgreSQL.
const SUPER_ADMIN = privateKeyToAccount(generatePrivateKey());
const TREASURY = privateKeyToAccount(generatePrivateKey());
const MATCHER_KEY = generatePrivateKey();
const MATCHER = privateKeyToAccount(MATCHER_KEY);
const ASSESSOR_ACCOUNTS = DEMO_ASSESSORS.map(() => privateKeyToAccount(generatePrivateKey()));
const CLIENT_ACCOUNTS = DEMO_CLIENTS.map(() => privateKeyToAccount(generatePrivateKey()));

const ISSUER_KEY = "0x" + "71".repeat(32);
const REGISTRY_KEY = "0x" + "82".repeat(32);

const OWNERSHIP_ARTIFACTS = {
  wasm: path.resolve("public/circuits/ownershipCredential.wasm"),
  zkey: path.resolve("public/circuits/ownershipCredential.zkey"),
};
const ASSESSOR_ARTIFACTS = {
  wasm: path.resolve("public/circuits/assessorCredential.wasm"),
  zkey: path.resolve("public/circuits/assessorCredential.zkey"),
};

/** In-memory IPFS store replacing only the external Pinata HTTP seam. */
const ipfsStore = new Map<string, Uint8Array<ArrayBuffer>>();

let anvil: Awaited<ReturnType<typeof startAnvil>>;
let meurc: `0x${string}`;
let registry: `0x${string}`;
let jobMarket: `0x${string}`;
let seeded: SeedDemoResult;
const assessorTokens = new Map<string, string>();
const clientTokens = new Map<string, string>();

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

async function deploy(contract: string, args: unknown[] = []): Promise<`0x${string}`> {
  const { abi, bytecode } = foundryArtifact(contract);
  const hash = await anvil.wallet(SUPER_ADMIN).deployContract({ abi, bytecode, args });
  return (await anvil.publicClient.waitForTransactionReceipt({ hash })).contractAddress!;
}

async function send(
  account: PrivateKeyAccount,
  address: `0x${string}`,
  abi: Abi,
  functionName: string,
  args: readonly unknown[] = []
) {
  const hash = await anvil.wallet(account).writeContract({ address, abi, functionName, args, chain: null } as never);
  const receipt = await anvil.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
  return { hash, receipt };
}

beforeAll(async () => {
  anvil = await startAnvil();

  const fundedAddresses = [
    SUPER_ADMIN.address,
    TREASURY.address,
    MATCHER.address,
    ...ASSESSOR_ACCOUNTS.map((a) => a.address),
    ...CLIENT_ACCOUNTS.map((c) => c.address),
  ];
  for (const address of fundedAddresses) {
    await anvil.publicClient.request({
      method: "anvil_setBalance",
      params: [address, toHex(10n ** 20n)],
    } as never);
  }

  // 1. Deploy all 5 contracts with demo defaults.
  const [issuerKey, registryKey] = await Promise.all([
    getIssuerPublicKey(ISSUER_KEY),
    getRegistryPublicKey(REGISTRY_KEY),
  ]);

  meurc = await deploy("MockEURC");
  registry = await deploy("AssessorRegistry", [
    await deploy("AssessorCredentialVerifier"),
    BigInt(issuerKey.ax),
    BigInt(issuerKey.ay),
    SUPER_ADMIN.address,
  ]);
  jobMarket = await deploy("JobMarket", [
    meurc,
    await deploy("OwnershipCredentialVerifier"),
    registry,
    BigInt(registryKey.ax),
    BigInt(registryKey.ay),
    SUPER_ADMIN.address,
    TREASURY.address,
  ]);
  await offsetJobIds(anvil, jobMarket);

  const jobMarketFullAbi = foundryArtifact("JobMarket").abi;
  const matcherRole = await anvil.publicClient.readContract({
    address: jobMarket,
    abi: jobMarketAbi,
    functionName: "MATCHER",
  });
  await send(SUPER_ADMIN, jobMarket, jobMarketFullAbi, "grantRole", [matcherRole, MATCHER.address]);

  const registryFullAbi = foundryArtifact("AssessorRegistry").abi;
  const jobMarketRole = await anvil.publicClient.readContract({
    address: registry,
    abi: registryFullAbi,
    functionName: "JOB_MARKET",
  });
  await send(SUPER_ADMIN, registry, registryFullAbi, "grantRole", [jobMarketRole, jobMarket]);

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("JOB_MARKET_ADDRESS", jobMarket);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", registry);
  vi.stubEnv("MOCK_EURC_ADDRESS", meurc);
  vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_KEY);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_KEY);
  vi.stubEnv("MATCHER_PRIVATE_KEY", MATCHER_KEY);
  vi.stubEnv("MATCHER_WAVE_WINDOW_SECONDS", "");
  vi.stubEnv("APP_URL", "https://veles.demo");

  // 2. Seed and ZK-register all 6 demo Assessors + issue 2 Registry OwnershipCredentials.
  seeded = await seedDemoDataset({
    assessorAddresses: ASSESSOR_ACCOUNTS.map((a) => a.address),
    clientAddresses: CLIENT_ACCOUNTS.map((c) => c.address),
    superAdminAddress: SUPER_ADMIN.address,
    issuerPrivateKey: ISSUER_KEY,
    registryPrivateKey: REGISTRY_KEY,
    onChain: {
      publicClient: anvil.publicClient,
      assessorRegistryAddress: registry,
      walletFor: (account) => anvil.wallet(account),
      assessorAccounts: ASSESSOR_ACCOUNTS,
      assessorArtifacts: ASSESSOR_ARTIFACTS,
    },
  });

  for (let i = 0; i < ASSESSOR_ACCOUNTS.length; i += 1) {
    assessorTokens.set(DEMO_ASSESSORS[i].id, await sessionToken(ASSESSOR_ACCOUNTS[i]));
  }
  for (let i = 0; i < CLIENT_ACCOUNTS.length; i += 1) {
    clientTokens.set(DEMO_CLIENTS[i].id, await sessionToken(CLIENT_ACCOUNTS[i]));
  }
}, 120_000);

afterAll(async () => {
  anvil?.stop();
  await cleanupDemoSeedData({
    assessorAddresses: ASSESSOR_ACCOUNTS.map((a) => a.address),
    clientAddresses: CLIENT_ACCOUNTS.map((c) => c.address),
  });
  vi.unstubAllEnvs();
});

describe("5-minute jury demo E2E smoke test", () => {
  it(
    "verifies Super Admin on-chain demo configuration and seeded 6 Assessors + 2 Clients",
    async () => {
      const initial = await readPlatformConfig();
      expect(initial).toEqual({
        ...DEMO_PLATFORM_PARAMS,
        treasury: TREASURY.address,
      });

      // Super Admin updates windows & fee on-chain, then restores demo preset.
      await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "setWindows", [90n, 600n, 300n, 180n]);
      await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "setFee", [1200n, TREASURY.address]);
      expect(await readPlatformConfig()).toEqual({
        waveWindow: 90,
        acceptWindow: 600,
        reportWindow: 300,
        autoReleaseWindow: 180,
        feeBps: 1200,
        treasury: TREASURY.address,
      });

      await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "setWindows", [
        BigInt(DEMO_PLATFORM_PARAMS.waveWindow),
        BigInt(DEMO_PLATFORM_PARAMS.acceptWindow),
        BigInt(DEMO_PLATFORM_PARAMS.reportWindow),
        BigInt(DEMO_PLATFORM_PARAMS.autoReleaseWindow),
      ]);
      await send(SUPER_ADMIN, jobMarket, jobMarketAbi, "setFee", [
        BigInt(DEMO_PLATFORM_PARAMS.feeBps),
        TREASURY.address,
      ]);
      expect(await readPlatformConfig()).toEqual({
        ...DEMO_PLATFORM_PARAMS,
        treasury: TREASURY.address,
      });

      // All 6 demo Assessors are active on-chain.
      expect(seeded.assessors).toHaveLength(6);
      for (const a of seeded.assessors) {
        expect(a.activeOnChain).toBe(true);
        const record = await anvil.publicClient.readContract({
          address: registry,
          abi: assessorRegistryAbi,
          functionName: "getAssessor",
          args: [a.walletAddress],
        });
        expect(record.active).toBe(true);
      }
      expect(seeded.clients).toHaveLength(2);
    },
    30_000
  );

  it(
    "runs main Zagreb car flow: faucet → ZK postJob → Wave 1 race → encrypted report → 90/10 payout",
    async () => {
      const client1Account = CLIENT_ACCOUNTS[0];
      const client1Token = clientTokens.get("zagreb-car")!;
      const client1Seed = seeded.clients[0];
      const zg1Account = ASSESSOR_ACCOUNTS[0];
      const zg2Account = ASSESSOR_ACCOUNTS[1];
      const zg1Token = assessorTokens.get("zg-1")!;
      const zg2Token = assessorTokens.get("zg-2")!;

      // 1. Client 1 claims mEURC via faucet().
      await send(client1Account, meurc, mockEurcAbi, "faucet");
      const price = await anvil.publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "categoryPrice",
        args: [0],
      });
      expect(price).toBe(100_000_000n); // 100 mEURC

      // 2. Client 1 encrypts damage description & photo with AES-256-GCM.
      const photoBytes = Buffer.from("demo-zagreb-car-damage-photo-jpeg").toString("base64");
      const encryptedJob = await encryptJobPayload({
        description: client1Seed.profile.detailedDescription,
        photos: [{ name: "branik.jpg", type: "image/jpeg", data: photoBytes }],
      });
      const descriptionCid = "bafydemozagrebcar001";
      ipfsStore.set(descriptionCid, encryptedJob.ciphertext);

      // 3. Client 1 generates real Groth16 ownership proof and posts the Job.
      const block = await anvil.publicClient.getBlock();
      const ownershipProof = await proveOwnership(
        client1Seed.credential,
        client1Account.address,
        Number(block.timestamp),
        OWNERSHIP_ARTIFACTS
      );

      await send(client1Account, meurc, mockEurcAbi, "approve", [jobMarket, price]);
      const { hash: postTxHash, receipt: postReceipt } = await send(
        client1Account,
        jobMarket,
        jobMarketAbi,
        "postJob",
        [
          0,
          BigInt(ownershipProof.vehicleCommitment),
          encryptedJob.descriptionHash,
          descriptionCid,
          client1Seed.profile.publicSummary,
          { timestamp: block.timestamp, ...ownershipProof.calldata },
        ]
      );
      const [posted] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: postReceipt.logs });
      const jobId = Number(posted.args.jobId);

      // 4. Record Job → triggers Matcher Wave 1 (<= 20 km).
      await recordPostedJob(client1Token, {
        txHash: postTxHash,
        location: client1Seed.profile.location,
        descriptionKey: encryptedJob.key,
      });

      const wave1Invites = await prisma.jobInvite.findMany({ where: { onChainJobId: jobId } });
      expect(wave1Invites.map((i) => i.assessorAddress).sort()).toEqual(
        [zg1Account.address, zg2Account.address].sort()
      );

      // Both Zagreb Assessors receive offers with valid Merkle proofs.
      const zg1Offers = await listAssessorOffers(zg1Token);
      const zg2Offers = await listAssessorOffers(zg2Token);
      const zg1Offer = zg1Offers.find((o) => o.onChainJobId === jobId);
      const zg2Offer = zg2Offers.find((o) => o.onChainJobId === jobId);
      expect(zg1Offer).toBeDefined();
      expect(zg2Offer).toBeDefined();
      expect(zg1Offer!.proof.length).toBeGreaterThan(0);
      expect(zg2Offer!.proof.length).toBeGreaterThan(0);

      // 5. Wave 1 acceptance race: ZG-1 succeeds, ZG-2 reverts.
      await send(zg1Account, jobMarket, jobMarketAbi, "acceptJob", [BigInt(jobId), zg1Offer!.proof]);
      await expect(
        anvil.wallet(zg2Account).writeContract({
          address: jobMarket,
          abi: jobMarketAbi,
          functionName: "acceptJob",
          args: [BigInt(jobId), zg2Offer!.proof],
          chain: null,
        } as never)
      ).rejects.toThrow();

      const assignedJob = await anvil.publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "getJob",
        args: [BigInt(jobId)],
      });
      expect(assignedJob.status).toBe(1); // ASSIGNED
      expect(assignedJob.assessor).toBe(zg1Account.address);

      // 6. ZG-1 fetches vehicle location & description key and decrypts payload; ZG-2 is denied.
      await expect(getJobSecrets(zg2Token, jobId)).rejects.toBeInstanceOf(JobAccessDeniedError);
      const secrets = await getJobSecrets(zg1Token, jobId);
      expect(secrets.location).toBe(client1Seed.profile.location);
      const decryptedJob = await decryptJobPayload(ipfsStore.get(secrets.descriptionCid)!, secrets.descriptionKey);
      expect(decryptedJob.description).toBe(client1Seed.profile.detailedDescription);
      expect(decryptedJob.photos[0].data).toBe(photoBytes);

      // 7. ZG-1 encrypts PDF Assessment Report and submits it on-chain + records key.
      const pdfBytes = new TextEncoder().encode("%PDF-1.4\n% VELES Demo Assessment Report (Zagreb)\n%%EOF\n");
      const encryptedReport = await encryptJobPayload({
        description: "Procjena štete: prednji branik + lijevi far = 1.450 EUR",
        photos: [
          {
            name: "izvjestaj-zagreb.pdf",
            type: "application/pdf",
            data: Buffer.from(pdfBytes).toString("base64"),
          },
        ],
      });
      const reportCid = "bafydemozagrebreport001";
      const reportHash = keccak256(encryptedReport.ciphertext);
      ipfsStore.set(reportCid, encryptedReport.ciphertext);

      const { hash: submitReportTx } = await send(zg1Account, jobMarket, jobMarketAbi, "submitReport", [
        BigInt(jobId),
        reportHash,
        reportCid,
      ]);
      const recordedReport = await recordSubmittedReport(zg1Token, jobId, submitReportTx, encryptedReport.key);
      expect(recordedReport.status).toBe("REPORT_SUBMITTED");

      // 8. Client 1 fetches report key, verifies hash, decrypts PDF, and confirms Job.
      const reportSecrets = await getReportSecrets(client1Token, jobId);
      const storedReportCiphertext = ipfsStore.get(reportSecrets.reportCid)!;
      expect(keccak256(storedReportCiphertext)).toBe(reportSecrets.reportHash.toLowerCase());
      const decryptedPdf = await decryptReportPdf(storedReportCiphertext, reportSecrets.reportKey);
      expect(new TextDecoder().decode(decryptedPdf)).toBe(new TextDecoder().decode(pdfBytes));

      const zg1Before = await anvil.publicClient.readContract({
        address: meurc,
        abi: mockEurcAbi,
        functionName: "balanceOf",
        args: [zg1Account.address],
      });
      const treasuryBefore = await anvil.publicClient.readContract({
        address: meurc,
        abi: mockEurcAbi,
        functionName: "balanceOf",
        args: [TREASURY.address],
      });

      await send(client1Account, jobMarket, jobMarketAbi, "confirmJob", [BigInt(jobId)]);

      const completedJob = await anvil.publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "getJob",
        args: [BigInt(jobId)],
      });
      expect(completedJob.status).toBe(3); // COMPLETED

      // Exact 90% Assessor / 10% Treasury payout.
      const zg1After = await anvil.publicClient.readContract({
        address: meurc,
        abi: mockEurcAbi,
        functionName: "balanceOf",
        args: [zg1Account.address],
      });
      const treasuryAfter = await anvil.publicClient.readContract({
        address: meurc,
        abi: mockEurcAbi,
        functionName: "balanceOf",
        args: [TREASURY.address],
      });
      expect(zg1After - zg1Before).toBe(90_000_000n); // 90 mEURC
      expect(treasuryAfter - treasuryBefore).toBe(10_000_000n); // 10 mEURC

      // AssessorRegistry reputation incremented.
      const zg1Record = await anvil.publicClient.readContract({
        address: registry,
        abi: assessorRegistryAbi,
        functionName: "getAssessor",
        args: [zg1Account.address],
      });
      expect(zg1Record.completedJobs).toBe(1);
    },
    120_000
  );

  it(
    "runs bonus Split vessel flow: Wave 1 (<= 20 km) empty → time warp → Wave 2 (<= 50 km) Rogoznica Assessor accepts",
    async () => {
      const client2Account = CLIENT_ACCOUNTS[1];
      const client2Token = clientTokens.get("split-vessel")!;
      const client2Seed = seeded.clients[1];
      const st2Account = ASSESSOR_ACCOUNTS[3]; // Petra Radić (Rogoznica, ~37 km, vessels)
      const st2Token = assessorTokens.get("st-2")!;

      // 1. Client 2 claims mEURC via faucet() and checks Jahta price (300 mEURC).
      await send(client2Account, meurc, mockEurcAbi, "faucet");
      const price = await anvil.publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "categoryPrice",
        args: [client2Seed.profile.category],
      });
      expect(price).toBe(300_000_000n); // 300 mEURC

      // 2. Encrypt vessel damage description & generate real Groth16 ownership proof.
      const encryptedJob = await encryptJobPayload({
        description: client2Seed.profile.detailedDescription,
        photos: [],
      });
      const descriptionCid = "bafydemosplitvessel002";
      ipfsStore.set(descriptionCid, encryptedJob.ciphertext);

      const block = await anvil.publicClient.getBlock();
      const ownershipProof = await proveOwnership(
        client2Seed.credential,
        client2Account.address,
        Number(block.timestamp),
        OWNERSHIP_ARTIFACTS
      );

      await send(client2Account, meurc, mockEurcAbi, "approve", [jobMarket, price]);
      const { hash: postTxHash, receipt: postReceipt } = await send(
        client2Account,
        jobMarket,
        jobMarketAbi,
        "postJob",
        [
          client2Seed.profile.category,
          BigInt(ownershipProof.vehicleCommitment),
          encryptedJob.descriptionHash,
          descriptionCid,
          client2Seed.profile.publicSummary,
          { timestamp: block.timestamp, ...ownershipProof.calldata },
        ]
      );
      const [posted] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: postReceipt.logs });
      const splitJobId = Number(posted.args.jobId);

      // 3. Record Job → Matcher publishes Wave 1 (<= 20 km): 0 eligible vessel Assessors!
      await recordPostedJob(client2Token, {
        txHash: postTxHash,
        location: client2Seed.profile.location,
        descriptionKey: encryptedJob.key,
      });

      const wave1Invites = await prisma.jobInvite.findMany({ where: { onChainJobId: splitJobId } });
      expect(wave1Invites).toHaveLength(0);
      const jobAfterWave1 = await anvil.publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "getJob",
        args: [BigInt(splitJobId)],
      });
      expect(jobAfterWave1.inviteRoot).toBe(zeroHash);

      // Rogoznica Assessor (st-2) is not offered the Job yet during Wave 1.
      const offersWave1 = await listAssessorOffers(st2Token);
      expect(offersWave1.find((o) => o.onChainJobId === splitJobId)).toBeUndefined();

      // 4. Warp Anvil time past waveWindow (60s) and advance Matcher to Wave 2 (<= 50 km).
      await anvil.publicClient.request({ method: "evm_increaseTime", params: [65] } as never);
      await anvil.publicClient.request({ method: "evm_mine", params: [] } as never);

      const afterWaveWindow = new Date(Date.now() + 65_000);
      const wave2 = await advanceJobWaves(splitJobId, afterWaveWindow);
      expect(wave2).toEqual({ wave: 2, published: true, status: "OPEN" });

      const wave2Invites = await prisma.jobInvite.findMany({ where: { onChainJobId: splitJobId } });
      expect(wave2Invites.map((i) => i.assessorAddress)).toEqual([st2Account.address]);

      // 5. Rogoznica vessel Assessor receives valid Wave 2 Merkle proof and accepts Job atomically.
      const offersWave2 = await listAssessorOffers(st2Token, afterWaveWindow);
      const st2Offer = offersWave2.find((o) => o.onChainJobId === splitJobId);
      expect(st2Offer).toBeDefined();
      expect(st2Offer!.wave).toBe(2);
      expect(st2Offer!.proof.length).toBeGreaterThanOrEqual(0);

      await send(st2Account, jobMarket, jobMarketAbi, "acceptJob", [BigInt(splitJobId), st2Offer!.proof]);

      const assignedSplitJob = await anvil.publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "getJob",
        args: [BigInt(splitJobId)],
      });
      expect(assignedSplitJob.status).toBe(1); // ASSIGNED
      expect(assignedSplitJob.assessor).toBe(st2Account.address);
    },
    120_000
  );
});
