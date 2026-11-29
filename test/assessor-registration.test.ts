import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { prisma } from "@/server/db";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { SuperAdminRequiredError } from "@/server/registry";
import {
  approveAssessorApplication,
  getOwnAssessorApplication,
  listAssessors,
  listEligibleAssessors,
  recordAssessorRegistration,
  recordAssessorRevocation,
  submitAssessorApplication,
} from "@/server/assessors";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { assessorCommitment, generateAssessorSecret, proveAssessorCredential } from "@/lib/assessor-credential";
import { foundryArtifact, startAnvil } from "./helpers/anvil";

vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async () => ({ lat: 45.8128, lon: 15.9452 })),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
// Anvil #4 / #5: other suites use #1-#3 against the same database in parallel.
const ASSESSOR = privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a");
const STRANGER = privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba");
// SUPER_ADMIN on AssessorRegistry only (not on JobMarket); fresh key, Anvil #0-#5 are shared.
const REGISTRY_ADMIN = privateKeyToAccount(generatePrivateKey());
const ISSUER_KEY = "0x" + "33".repeat(32);
const ARTIFACTS = {
  wasm: path.resolve("public/circuits/assessorCredential.wasm"),
  zkey: path.resolve("public/circuits/assessorCredential.zkey"),
};
// OSOBNO (bit 0) + PLOVILO (bit 3)
const CATEGORIES = 0b1001;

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
let registry: `0x${string}`;
const tokens: Record<"admin" | "registryAdmin" | "assessor" | "stranger", string> = {
  admin: "",
  registryAdmin: "",
  assessor: "",
  stranger: "",
};
const wallets = [ASSESSOR.address, STRANGER.address];

async function deploy(contract: string, args: unknown[] = []): Promise<`0x${string}`> {
  const { abi, bytecode } = foundryArtifact(contract);
  const hash = await anvil.wallet(SUPER_ADMIN).deployContract({ abi, bytecode, args });
  return (await anvil.publicClient.waitForTransactionReceipt({ hash })).contractAddress!;
}

async function cleanup() {
  await prisma.assessorApplication.deleteMany({ where: { walletAddress: { in: wallets } } });
  await prisma.assessor.deleteMany({ where: { walletAddress: { in: wallets } } });
}

beforeAll(async () => {
  anvil = await startAnvil();
  const meurc = await deploy("MockEURC");
  const ownershipVerifier = await deploy("OwnershipCredentialVerifier");
  const issuer = await getIssuerPublicKey(ISSUER_KEY);
  const assessorVerifier = await deploy("AssessorCredentialVerifier");
  registry = await deploy("AssessorRegistry", [
    assessorVerifier,
    BigInt(issuer.ax),
    BigInt(issuer.ay),
    SUPER_ADMIN.address,
  ]);
  const jobMarket = await deploy("JobMarket", [meurc, ownershipVerifier, registry, 1n, 2n, SUPER_ADMIN.address, SUPER_ADMIN.address]);

  const role = await anvil.publicClient.readContract({ address: registry, abi: assessorRegistryAbi, functionName: "SUPER_ADMIN" });
  await anvil.publicClient.waitForTransactionReceipt({
    hash: await anvil.wallet(SUPER_ADMIN).writeContract({
      address: registry,
      abi: foundryArtifact("AssessorRegistry").abi,
      functionName: "grantRole",
      args: [role, REGISTRY_ADMIN.address],
    } as never),
  });
  await anvil.publicClient.request({ method: "anvil_setBalance" as never, params: [REGISTRY_ADMIN.address, "0x56BC75E2D63100000"] as never });

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("JOB_MARKET_ADDRESS", jobMarket);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", registry);
  vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_KEY);

  await cleanup();
  tokens.admin = await sessionToken(SUPER_ADMIN);
  tokens.assessor = await sessionToken(ASSESSOR);
  tokens.stranger = await sessionToken(STRANGER);
  tokens.registryAdmin = await sessionToken(REGISTRY_ADMIN);
}, 60_000);

afterAll(async () => {
  anvil?.stop();
  await cleanup();
  vi.unstubAllEnvs();
});

/** Applies, gets approved and returns the applicant's `register` calldata (real Groth16 proof). */
async function approvedRegistration(account: PrivateKeyAccount, token: string) {
  const assessorSecret = generateAssessorSecret();
  const application = await submitAssessorApplication(token, {
    name: "Ivan Horvat",
    email: "ivan.horvat@example.hr",
    phone: "+385 91 123 4567",
    baseLocation: "Ilica 1, Zagreb",
    categories: CATEGORIES,
    licenceNumber: "HR-PROC-2026-0042",
    licenceCid: "bafylicence0",
    licenceKey: "A".repeat(43) + "=",
    assessorCommitment: await assessorCommitment(assessorSecret),
  });
  await approveAssessorApplication(tokens.admin, { applicationId: application.id });
  const credential = (await getOwnAssessorApplication(token))!.credential!;
  const { timestamp } = await anvil.publicClient.getBlock();
  const proof = await proveAssessorCredential({ ...credential, assessorSecret }, account.address, Number(timestamp), ARTIFACTS);
  return {
    nullifier: BigInt(proof.nullifier),
    name: BigInt(proof.publicSignals[3]),
    categories: BigInt(credential.categories),
    expiry: BigInt(credential.expiry),
    timestamp,
    ...proof.calldata,
  };
}

async function send(account: PrivateKeyAccount, functionName: "register" | "revokeAssessor", args: readonly unknown[]) {
  const hash = await anvil.wallet(account).writeContract({
    address: registry,
    abi: assessorRegistryAbi,
    functionName,
    args,
  } as never);
  await anvil.publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

describe("Assessor registration sync", () => {
  it("records a successful register receipt from AssessorRegistry only for the session address", async () => {
    const proof = await approvedRegistration(ASSESSOR, tokens.assessor);
    expect(await listEligibleAssessors(0)).toEqual([]);

    const txHash = await send(ASSESSOR, "register", [proof]);
    await expect(recordAssessorRegistration(tokens.stranger, txHash)).rejects.toThrow(/own registration/);

    const assessor = await recordAssessorRegistration(tokens.assessor, txHash);
    expect(assessor).toMatchObject({
      walletAddress: ASSESSOR.address,
      active: true,
      registrationTxHash: txHash,
      email: "ivan.horvat@example.hr",
      baseLocation: "Ilica 1, Zagreb",
    });
    // Idempotent.
    expect((await recordAssessorRegistration(tokens.assessor, txHash)).active).toBe(true);
  });

  it("rejects a transaction without AssessorRegistered from the configured AssessorRegistry", async () => {
    const hash = await anvil.wallet(ASSESSOR).sendTransaction({ to: STRANGER.address, value: 1n });
    await anvil.publicClient.waitForTransactionReceipt({ hash });
    await expect(recordAssessorRegistration(tokens.assessor, hash)).rejects.toThrow(/AssessorRegistered/);
  });

  it("lists active Assessors eligible on chain for a category", async () => {
    const plovilo = await listEligibleAssessors(3);
    expect(plovilo.map((a) => a.walletAddress)).toEqual([ASSESSOR.address]);
    expect(plovilo[0]).toMatchObject({ latitude: 45.8128, longitude: 15.9452, categories: CATEGORIES });
    expect(await listEligibleAssessors(1)).toEqual([]);
  });

  it("lists Assessors with their on-chain Credential for Super Admins only", async () => {
    await expect(listAssessors(tokens.assessor)).rejects.toBeInstanceOf(SuperAdminRequiredError);
    expect((await listAssessors(tokens.registryAdmin)).map((a) => a.walletAddress)).toContain(ASSESSOR.address);
    const mine = (await listAssessors(tokens.admin)).find((a) => a.walletAddress === ASSESSOR.address);
    expect(mine).toMatchObject({
      name: "Ivan Horvat",
      email: "ivan.horvat@example.hr",
      categories: CATEGORIES,
      active: true,
      revokedAt: null,
      onChain: { active: true, completedJobs: 0, disputedJobs: 0, missedJobs: 0 },
    });
    expect(mine!.onChain.expiry).toBeGreaterThan(Date.now() / 1000);
  });
});

describe("Assessor revocation sync", () => {
  it("records a revokeAssessor receipt for Super Admins and drops the Assessor from the eligible list", async () => {
    // Revocation is governed by SUPER_ADMIN on AssessorRegistry, not on JobMarket.
    const txHash = await send(REGISTRY_ADMIN, "revokeAssessor", [ASSESSOR.address, "Licenca oduzeta"]);
    await expect(recordAssessorRevocation(tokens.assessor, txHash)).rejects.toBeInstanceOf(SuperAdminRequiredError);

    const revoked = await recordAssessorRevocation(tokens.registryAdmin, txHash);
    expect(revoked).toMatchObject({ walletAddress: ASSESSOR.address, active: false, revocationReason: "Licenca oduzeta" });
    expect(revoked.revokedAt).toBeInstanceOf(Date);
    expect(await listEligibleAssessors(3)).toEqual([]);
  });
});
