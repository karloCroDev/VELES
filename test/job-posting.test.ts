import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { parseEventLogs, type Hex } from "viem";
import { prisma } from "@/server/db";
import {
  AuthUnauthorizedError,
  buildSiweMessageParams,
  createSiweNonceRecord,
  verifySiweAndCreateSession,
} from "@/server/siwe-session";
import {
  SuperAdminRequiredError,
  claimOwnershipCredentials,
  issueOwnershipCredential,
  listClientOwnershipCredentials,
  listIssuedOwnershipCredentials,
} from "@/server/registry";
import { findClientJob, listClientJobs, recordPostedJob, syncJobStatus } from "@/server/jobs";
import { POST as uploadToIpfs } from "@/app/api/ipfs/route";
import { getRegistryPublicKey, signOwnershipCredential } from "@/server/registry-eddsa";
import { hashAssetIdentifier, proveOwnership } from "@/lib/ownership-credential";
import { decryptJobPayload, encryptJobPayload } from "@/lib/job-encryption";
import { jobMarketAbi } from "@/lib/job-market";
import { mockEurcAbi } from "@/lib/meurc";
import { foundryArtifact, offsetJobIds, startAnvil } from "./helpers/anvil";

// Stub external services at the adapter seam only.
const pinned = new Map<string, Uint8Array>();
vi.mock("@/server/adapters/pinata", () => ({
  pinFile: vi.fn(async (bytes: Uint8Array) => {
    const cid = `bafytest${pinned.size}`;
    pinned.set(cid, bytes);
    return { cid };
  }),
}));
vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async (query: string) => (query.includes("Zagreb") ? { lat: 45.8128, lon: 15.9452 } : null)),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const CLIENT = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const STRANGER = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const REGISTRY_KEY = "0x" + "33".repeat(32);
const ARTIFACTS = {
  wasm: path.resolve("public/circuits/ownershipCredential.wasm"),
  zkey: path.resolve("public/circuits/ownershipCredential.zkey"),
};
const DETAILED_DESCRIPTION = "Udarac u prednji lijevi dio. Ostecen branik i lijevi far.";
const PUBLIC_SUMMARY = "Sudar na raskrizju, prednji dio";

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
let meurc: `0x${string}`;
const tokens: Record<"admin" | "client" | "stranger", string> = { admin: "", client: "", stranger: "" };

async function deploy(contract: string, args: unknown[] = []): Promise<`0x${string}`> {
  const { abi, bytecode } = foundryArtifact(contract);
  const hash = await anvil.wallet(SUPER_ADMIN).deployContract({ abi, bytecode, args });
  const receipt = await anvil.publicClient.waitForTransactionReceipt({ hash });
  return receipt.contractAddress!;
}

async function send(account: PrivateKeyAccount, request: Parameters<ReturnType<typeof anvil.wallet>["writeContract"]>[0]) {
  const hash = await anvil.wallet(account).writeContract(request);
  await anvil.publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

beforeAll(async () => {
  anvil = await startAnvil();
  const registry = await getRegistryPublicKey(REGISTRY_KEY);
  meurc = await deploy("MockEURC");
  const verifier = await deploy("OwnershipCredentialVerifier");
  // Real verifier, but no Assessor registration here: posting only needs the registry address.
  const assessorRegistry = await deploy("AssessorRegistry", [
    await deploy("AssessorCredentialVerifier"),
    0n,
    0n,
    SUPER_ADMIN.address,
  ]);
  jobMarket = await deploy("JobMarket", [
    meurc,
    verifier,
    assessorRegistry,
    BigInt(registry.ax),
    BigInt(registry.ay),
    SUPER_ADMIN.address,
    SUPER_ADMIN.address,
  ]);
  await offsetJobIds(anvil, jobMarket);

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("JOB_MARKET_ADDRESS", jobMarket);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_KEY);

  await prisma.job.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.ownershipCredential.deleteMany({ where: { clientAddress: { in: [CLIENT.address, STRANGER.address] } } });
  tokens.admin = await sessionToken(SUPER_ADMIN);
  tokens.client = await sessionToken(CLIENT);
  tokens.stranger = await sessionToken(STRANGER);
}, 60_000);

afterAll(async () => {
  anvil?.stop();
  await prisma.job.deleteMany({ where: { clientAddress: CLIENT.address } });
  await prisma.ownershipCredential.deleteMany({ where: { clientAddress: { in: [CLIENT.address, STRANGER.address] } } });
  vi.unstubAllEnvs();
});

async function issueCarCredential() {
  return issueOwnershipCredential(tokens.admin, {
    clientAddress: CLIENT.address,
    category: 0,
    vinHash: await hashAssetIdentifier("WVWZZZ1JZXW000001"),
    expiry: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
  });
}

describe("Simulated Registry issues ownership Credentials", () => {
  it("lets a Super Admin (on-chain SUPER_ADMIN role) issue a signed Credential", async () => {
    const issued = await issueCarCredential();
    const registry = await getRegistryPublicKey(REGISTRY_KEY);

    expect(issued.credential.clientAddress).toBe(CLIENT.address);
    expect(issued.credential.registryKey).toEqual(registry);
    expect(issued.credential.salt).toMatch(/^\d+$/);
    const listed = await listIssuedOwnershipCredentials(tokens.admin);
    expect(listed.map((c) => c.id)).toContain(issued.id);
  });

  it("rejects issuance without a session or without the SUPER_ADMIN role", async () => {
    const input = { clientAddress: CLIENT.address, category: 0, vinHash: "1", expiry: Math.floor(Date.now() / 1000) + 60 };
    await expect(issueOwnershipCredential(null, input)).rejects.toBeInstanceOf(AuthUnauthorizedError);
    await expect(issueOwnershipCredential(tokens.stranger, input)).rejects.toBeInstanceOf(SuperAdminRequiredError);
    await expect(listIssuedOwnershipCredentials(tokens.client)).rejects.toBeInstanceOf(SuperAdminRequiredError);
  });

  it("rejects an already expired Credential", async () => {
    await expect(
      issueOwnershipCredential(tokens.admin, { clientAddress: CLIENT.address, category: 0, vinHash: "1", expiry: 1 })
    ).rejects.toThrow();
  });

  it("hands Credentials only to their owner", async () => {
    const issued = await issueCarCredential();
    const mine = await listClientOwnershipCredentials(tokens.client);
    expect(mine.map((c) => c.id)).toContain(issued.id);
    expect(await listClientOwnershipCredentials(tokens.stranger)).toEqual([]);
  });

  it("marks Credentials claimed only when the Client claims them, not when listing", async () => {
    const issued = await issueCarCredential();
    const claimedAt = async () =>
      (await listIssuedOwnershipCredentials(tokens.admin)).find((c) => c.id === issued.id)?.claimedAt;
    await listClientOwnershipCredentials(tokens.client);
    expect(await claimedAt()).toBeNull();
    await claimOwnershipCredentials(tokens.client);
    expect(await claimedAt()).not.toBeNull();
  });
});

describe("Client posts and cancels a Job", () => {
  let jobId: bigint;
  let price: bigint;
  let descriptionKey: string;
  let txHash: Hex;
  let approveHash: Hex;

  it("pins only ciphertext via the IPFS proxy, then posts the Job on chain with an ownership proof", async () => {
    const unauthenticated = await uploadToIpfs(new Request("http://localhost/api/ipfs", { method: "POST", body: "x" }));
    expect(unauthenticated.status).toBe(401);

    const encrypted = await encryptJobPayload({
      description: DETAILED_DESCRIPTION,
      photos: [{ name: "branik.jpg", type: "image/jpeg", data: "AAEC" }],
    });
    const response = await uploadToIpfs(
      new Request("http://localhost/api/ipfs", {
        method: "POST",
        headers: { cookie: `veles_session=${encodeURIComponent(tokens.client)}` },
        body: encrypted.ciphertext,
      })
    );
    expect(response.status).toBe(200);
    const { cid } = (await response.json()) as { cid: string };

    const stored = pinned.get(cid)!;
    expect(new TextDecoder().decode(stored)).not.toContain("branik");
    expect((await decryptJobPayload(new Uint8Array(stored), encrypted.key)).description).toBe(DETAILED_DESCRIPTION);

    const [credential] = await listClientOwnershipCredentials(tokens.client);
    const block = await anvil.publicClient.getBlock();
    const proof = await proveOwnership(credential.credential, CLIENT.address, Number(block.timestamp), ARTIFACTS);

    price = await anvil.publicClient.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "categoryPrice", args: [0] });
    await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "faucet", chain: null });
    approveHash = await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "approve", args: [jobMarket, price], chain: null });
    txHash = await send(CLIENT, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "postJob",
      args: [
        0,
        BigInt(proof.vehicleCommitment),
        encrypted.descriptionHash,
        cid,
        PUBLIC_SUMMARY,
        { timestamp: block.timestamp, ...proof.calldata },
      ],
      chain: null,
    });
    const receipt = await anvil.publicClient.getTransactionReceipt({ hash: txHash });
    [{ args: { jobId } }] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: receipt.logs });
    descriptionKey = encrypted.key;
  });

  it("records the posted Job with its location and decryption key after verifying the receipt", async () => {
    await expect(
      recordPostedJob(tokens.stranger, { txHash, location: "Ilica 242, Zagreb", descriptionKey })
    ).rejects.toThrow(/client/i);
    await expect(
      recordPostedJob(tokens.client, { txHash: approveHash, location: "Ilica 242, Zagreb", descriptionKey })
    ).rejects.toThrow(/JobPosted/);

    const recorded = await recordPostedJob(tokens.client, { txHash, location: "Ilica 242, Zagreb", descriptionKey });
    expect(recorded).toMatchObject({ onChainJobId: Number(jobId), status: "OPEN", price: price.toString() });

    // No key-release interface exists yet (ticket #5), so check storage directly.
    const row = await prisma.job.findUniqueOrThrow({ where: { onChainJobId: Number(jobId) } });
    expect(row).toMatchObject({
      clientAddress: CLIENT.address,
      descriptionKey,
      location: "Ilica 242, Zagreb",
      latitude: 45.8128,
      longitude: 15.9452,
    });

    // Recording again must not replace the key that decrypts the pinned ciphertext.
    await recordPostedJob(tokens.client, { txHash, location: "Split", descriptionKey: "B".repeat(43) + "=" });
    expect(await prisma.job.findUniqueOrThrow({ where: { onChainJobId: Number(jobId) } })).toMatchObject({
      descriptionKey,
      location: "Ilica 242, Zagreb",
    });

    const onChain = await anvil.publicClient.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "getJob", args: [jobId] });
    expect(JSON.stringify(onChain, (_, v) => (typeof v === "bigint" ? v.toString() : v))).not.toMatch(/Ilica|WVWZZZ/);
  });

  it("shows the recorded Job only to its Client, as an open 100 mEURC car Job", async () => {
    const id = String(jobId);
    expect((await listClientJobs(tokens.client)).map((j) => j.id)).toContain(id);
    expect(await findClientJob(tokens.client, id)).toMatchObject({
      id,
      status: "Otvoren",
      categoryLabel: "Osobni automobil",
      publicSummary: PUBLIC_SUMMARY,
      location: "Ilica 242, Zagreb",
      escrowMeurc: 100,
      transactions: [{ method: "postJob", txHash }],
    });
    expect((await listClientJobs(tokens.stranger)).map((j) => j.id)).not.toContain(id);
    expect(await findClientJob(tokens.stranger, id)).toBeNull();
    expect(await findClientJob(tokens.client, "not-a-job")).toBeNull();
    await expect(listClientJobs(null)).rejects.toBeInstanceOf(AuthUnauthorizedError);
  });

  it("refunds the full escrow on cancel and syncs status to CANCELLED", async () => {
    const balance = () =>
      anvil.publicClient.readContract({ address: meurc, abi: mockEurcAbi, functionName: "balanceOf", args: [CLIENT.address] });
    const before = await balance();
    await send(CLIENT, { address: jobMarket, abi: jobMarketAbi, functionName: "cancelJob", args: [jobId], chain: null });

    expect(await balance()).toBe(before + price);
    expect(await syncJobStatus(tokens.client, Number(jobId))).toBe("CANCELLED");
    expect((await findClientJob(tokens.client, String(jobId)))?.status).toBe("Otkazan");
  });

  it("accepts a real Groth16 proof signed by a rotated Registry key and rejects the old key", async () => {
    const rotatedKeyHex = "0x" + "44".repeat(32);
    const rotatedPublicKey = await getRegistryPublicKey(rotatedKeyHex);
    const vinHash = await hashAssetIdentifier("WVWZZZ1JZXW000099");
    const block = await anvil.publicClient.getBlock();
    const expiry = Number(block.timestamp) + 365 * 24 * 3600;

    const oldCred = await signOwnershipCredential({ clientAddress: CLIENT.address, category: 0, vinHash, expiry }, REGISTRY_KEY);
    const newCred = await signOwnershipCredential({ clientAddress: CLIENT.address, category: 0, vinHash, expiry }, rotatedKeyHex);
    const [oldProof, newProof] = await Promise.all([
      proveOwnership(oldCred, CLIENT.address, Number(block.timestamp), ARTIFACTS),
      proveOwnership(newCred, CLIENT.address, Number(block.timestamp), ARTIFACTS),
    ]);

    const descHash = `0x${"ab".repeat(32)}` as Hex;
    const postArgs = (proof: typeof oldProof) =>
      [0, BigInt(proof.vehicleCommitment), descHash, "bafytestrotation", PUBLIC_SUMMARY, { timestamp: block.timestamp, ...proof.calldata }] as const;

    await send(CLIENT, { address: meurc, abi: mockEurcAbi, functionName: "approve", args: [jobMarket, price * 2n], chain: null });

    // Before rotation: proof signed by the new key is rejected.
    await expect(
      anvil.publicClient.simulateContract({
        account: CLIENT,
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "postJob",
        args: postArgs(newProof),
      }),
    ).rejects.toThrow();

    // Rotate on-chain Registry public key as Super Admin.
    const rotateHash = await send(SUPER_ADMIN, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "setRegistryPublicKey",
      args: [BigInt(rotatedPublicKey.ax), BigInt(rotatedPublicKey.ay)],
      chain: null,
    });
    const rotateReceipt = await anvil.publicClient.getTransactionReceipt({ hash: rotateHash });
    const [rotatedEvent] = parseEventLogs({
      abi: jobMarketAbi,
      eventName: "RegistryPublicKeyRotated",
      logs: rotateReceipt.logs,
    });
    expect(rotatedEvent.args).toEqual({
      registryAx: BigInt(rotatedPublicKey.ax),
      registryAy: BigInt(rotatedPublicKey.ay),
    });

    // After rotation: old key proof is rejected and new key proof succeeds.
    await expect(
      anvil.publicClient.simulateContract({
        account: CLIENT,
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "postJob",
        args: postArgs(oldProof),
      }),
    ).rejects.toThrow();

    const postedHash = await send(CLIENT, {
      address: jobMarket,
      abi: jobMarketAbi,
      functionName: "postJob",
      args: postArgs(newProof),
      chain: null,
    });
    const postedReceipt = await anvil.publicClient.getTransactionReceipt({ hash: postedHash });
    const [postedEvent] = parseEventLogs({ abi: jobMarketAbi, eventName: "JobPosted", logs: postedReceipt.logs });
    expect(postedEvent.args.client).toBe(CLIENT.address);
    expect(postedEvent.args.vehicleCommitment).toBe(BigInt(newProof.vehicleCommitment));
  });
});
