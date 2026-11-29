import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as snarkjs from "snarkjs";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { prisma } from "@/server/db";
import {
  AuthUnauthorizedError,
  buildSiweMessageParams,
  createSiweNonceRecord,
  verifySiweAndCreateSession,
} from "@/server/siwe-session";
import { SuperAdminRequiredError } from "@/server/registry";
import {
  BaseLocationNotFoundError,
  approveAssessorApplication,
  getAssessorApplicationDocument,
  getOwnAssessorApplication,
  listAssessorApplications,
  rejectAssessorApplication,
  submitAssessorApplication,
} from "@/server/assessors";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import {
  assessorCommitment,
  generateAssessorSecret,
  hashLicence,
  proveAssessorCredential,
} from "@/lib/assessor-credential";
import { foundryArtifact, startAnvil } from "./helpers/anvil";

// Stub external services at the adapter seam only.
vi.mock("@/server/adapters/nominatim", () => ({
  geocode: vi.fn(async (query: string) => (query.includes("Zagreb") ? { lat: 45.8128, lon: 15.9452 } : null)),
}));

const SUPER_ADMIN = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const APPLICANT = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");
const STRANGER = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const ISSUER_KEY = "0x" + "33".repeat(32);
const REGISTRY_KEY = "0x" + "33".repeat(32);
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
const tokens: Record<"admin" | "applicant" | "stranger", string> = { admin: "", applicant: "", stranger: "" };
const wallets = [APPLICANT.address, STRANGER.address];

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
  // Assessor review is governed by SUPER_ADMIN on AssessorRegistry; only that role is read here.
  const issuer = await getIssuerPublicKey(ISSUER_KEY);
  const assessorRegistry = await deploy("AssessorRegistry", [
    await deploy("AssessorCredentialVerifier"),
    BigInt(issuer.ax),
    BigInt(issuer.ay),
    SUPER_ADMIN.address,
  ]);

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", assessorRegistry);
  vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_KEY);
  vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_KEY);

  await cleanup();
  tokens.admin = await sessionToken(SUPER_ADMIN);
  tokens.applicant = await sessionToken(APPLICANT);
  tokens.stranger = await sessionToken(STRANGER);
}, 60_000);

afterAll(async () => {
  anvil?.stop();
  await cleanup();
  vi.unstubAllEnvs();
});

async function applicationInput(overrides: Record<string, unknown> = {}) {
  const assessorSecret = generateAssessorSecret();
  return {
    assessorSecret,
    input: {
      name: "Ivan Horvat",
      email: "ivan.horvat@example.hr",
      phone: "+385 91 123 4567",
      baseLocation: "Ilica 1, Zagreb",
      categories: CATEGORIES,
      licenceNumber: "HR-PROC-2026-0042",
      licenceCid: "bafylicence0",
      licenceKey: "A".repeat(43) + "=",
      assessorCommitment: await assessorCommitment(assessorSecret),
      ...overrides,
    },
  };
}

describe("Assessor submits an application", () => {
  it("requires a SIWE session and stores the application as PENDING for the session address", async () => {
    const { input } = await applicationInput();
    await expect(submitAssessorApplication(null, input)).rejects.toBeInstanceOf(AuthUnauthorizedError);

    const application = await submitAssessorApplication(tokens.applicant, input);
    expect(application.walletAddress).toBe(APPLICANT.address);
    expect(application.status).toBe("PENDING");
    expect(application.latitude).toBeCloseTo(45.8128);
    expect(application.longitude).toBeCloseTo(15.9452);

    const listed = await listAssessorApplications(tokens.admin);
    expect(listed.find((a) => a.id === application.id)?.email).toBe("ivan.horvat@example.hr");
  });
});

describe("Application input validation", () => {
  it("rejects invalid input and a base location that does not geocode", async () => {
    const reject = async (overrides: Record<string, unknown>) =>
      expect(submitAssessorApplication(tokens.stranger, (await applicationInput(overrides)).input)).rejects.toThrow();
    await reject({ name: "Ivana Horvat-Kovačević Šimunović" }); // 36 UTF-8 bytes
    await reject({ email: "not-an-email" });
    await reject({ categories: 0 });
    await reject({ categories: 1 << 14 });
    await reject({ licenceKey: "short" });
    await reject({ assessorCommitment: "abc" });
    await expect(
      submitAssessorApplication(tokens.stranger, (await applicationInput({ baseLocation: "Nepoznato mjesto" })).input)
    ).rejects.toBeInstanceOf(BaseLocationNotFoundError);
    expect(await getOwnAssessorApplication(tokens.stranger)).toBeNull();
  });

  it("allows only one PENDING application per address", async () => {
    await expect(submitAssessorApplication(tokens.applicant, (await applicationInput()).input)).rejects.toThrow(
      /already pending/
    );
  });
});

describe("Super Admin reviews applications", () => {
  it("restricts listing, document access and review to on-chain SUPER_ADMIN", async () => {
    const pending = (await getOwnAssessorApplication(tokens.applicant))!;
    for (const token of [tokens.applicant, tokens.stranger]) {
      await expect(listAssessorApplications(token)).rejects.toBeInstanceOf(SuperAdminRequiredError);
      await expect(getAssessorApplicationDocument(token, pending.id)).rejects.toBeInstanceOf(SuperAdminRequiredError);
      await expect(approveAssessorApplication(token, { applicationId: pending.id })).rejects.toBeInstanceOf(
        SuperAdminRequiredError
      );
      await expect(rejectAssessorApplication(token, { applicationId: pending.id })).rejects.toBeInstanceOf(
        SuperAdminRequiredError
      );
    }
    expect(await getAssessorApplicationDocument(tokens.admin, pending.id)).toEqual({
      licenceCid: "bafylicence0",
      licenceKey: "A".repeat(43) + "=",
    });
  });

  it("answers an unknown application id with 404", async () => {
    await expect(getAssessorApplicationDocument(tokens.admin, "missing-application")).rejects.toMatchObject({ status: 404 });
    await expect(approveAssessorApplication(tokens.admin, { applicationId: "missing-application" })).rejects.toMatchObject({
      status: 404,
    });
    await expect(rejectAssessorApplication(tokens.admin, { applicationId: "missing-application" })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("rejects an application with a reason; the applicant sees it and may apply again", async () => {
    const own = (await getOwnAssessorApplication(tokens.applicant))!;
    const rejected = await rejectAssessorApplication(tokens.admin, { applicationId: own.id, reason: "Nečitljiva licenca" });
    expect(rejected.status).toBe("REJECTED");
    await expect(approveAssessorApplication(tokens.admin, { applicationId: own.id })).rejects.toThrow(/not pending/);

    const mine = (await getOwnAssessorApplication(tokens.applicant))!;
    expect(mine.status).toBe("REJECTED");
    expect(mine.rejectionReason).toBe("Nečitljiva licenca");
    expect(mine.credential).toBeNull();
  });

  it("approves with an Issuer-signed Credential that proveAssessorCredential accepts, only for the applicant", async () => {
    const { input, assessorSecret } = await applicationInput();
    const application = await submitAssessorApplication(tokens.applicant, input);
    expect(await getOwnAssessorApplication(tokens.stranger)).toBeNull();

    const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
    const approved = await approveAssessorApplication(tokens.admin, { applicationId: application.id, expiry });
    expect(approved.status).toBe("APPROVED");

    const own = (await getOwnAssessorApplication(tokens.applicant))!;
    expect(own.status).toBe("APPROVED");
    const credential = own.credential!;
    expect(credential.issuerKey).toEqual(await getIssuerPublicKey(ISSUER_KEY));
    expect(credential).toMatchObject({ name: "Ivan Horvat", categories: CATEGORIES, expiry });
    expect(credential.licenceHash).toBe(await hashLicence("HR-PROC-2026-0042"));
    expect(JSON.stringify(credential)).not.toContain("HR-PROC-2026-0042");

    const now = Math.floor(Date.now() / 1000);
    const proof = await proveAssessorCredential({ ...credential, assessorSecret }, APPLICANT.address, now, ARTIFACTS);
    const vkey = JSON.parse(readFileSync(path.resolve("public/circuits/assessorCredential.vkey.json"), "utf8"));
    expect(await snarkjs.groth16.verify(vkey, proof.publicSignals, proof.proof)).toBe(true);

    // The Matcher reads approved Assessors with contact data and base location.
    const assessor = await prisma.assessor.findUniqueOrThrow({ where: { walletAddress: APPLICANT.address } });
    expect(assessor).toMatchObject({
      commitmentHash: input.assessorCommitment,
      name: "Ivan Horvat",
      email: "ivan.horvat@example.hr",
      phone: "+385 91 123 4567",
      baseLocation: "Ilica 1, Zagreb",
      categories: CATEGORIES,
    });
    expect(assessor.latitude).toBeCloseTo(45.8128);
    expect(assessor.longitude).toBeCloseTo(15.9452);
  });
});
