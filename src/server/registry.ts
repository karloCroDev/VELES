import { getAddress, isAddress, toHex } from "viem";
import { z } from "zod";
import { jobMarketAbi } from "@/lib/job-market";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { SNARK_SCALAR_FIELD, type OwnershipCredentialData, type RegistryPublicKey } from "@/lib/ownership-credential";
import { getJobMarketAddress, getPublicClient, hasSuperAdminRole } from "@/server/chain";
import { prisma } from "@/server/db";
import { signOwnershipCredential } from "@/server/registry-eddsa";
import { requireAuthSession, type AuthenticatedSession } from "@/server/siwe-session";

export class SuperAdminRequiredError extends Error {
  readonly status = 403;

  constructor(message = "Forbidden: SUPER_ADMIN role required") {
    super(message);
    this.name = "SuperAdminRequiredError";
  }
}

export interface IssuedOwnershipCredential {
  id: string;
  criteria: string;
  credential: OwnershipCredentialData;
  claimedAt: string | null;
  createdAt: string;
}

/** Highest asset category bit index (JobMarket prices bits 0-13). */
const MAX_CATEGORY = ASSET_CATEGORIES.length - 1;

export const issueSchema = z.object({
  clientAddress: z
    .string()
    .refine((v) => isAddress(v), "Invalid Client address")
    .transform((v) => getAddress(v)),
  category: z.number().int().min(0).max(MAX_CATEGORY),
  vinHash: z
    .string()
    .regex(/^\d{1,78}$/)
    .refine((v) => BigInt(v) < SNARK_SCALAR_FIELD, "vinHash must be a field element"),
  criteria: z.string().trim().max(80).default(""),
  expiry: z
    .number()
    .int()
    .refine((v) => v > Math.floor(Date.now() / 1000), "Credential expiry must be in the future")
    .refine((v) => v < 2 ** 63, "Credential expiry too large"),
});

/** SUPER_ADMIN on `contract`, the contract that governs the action (default JobMarket). */
export async function requireSuperAdmin(
  token: string | null | undefined,
  contract: Parameters<typeof hasSuperAdminRole>[1] = "JobMarket"
): Promise<AuthenticatedSession> {
  const session = await requireAuthSession(token);
  if (!(await hasSuperAdminRole(session.address, contract))) {
    throw new SuperAdminRequiredError();
  }
  return session;
}

function toIssued(row: {
  id: string;
  criteria: string;
  data: unknown;
  claimedAt: Date | null;
  createdAt: Date;
}): IssuedOwnershipCredential {
  return {
    id: row.id,
    criteria: row.criteria,
    credential: row.data as OwnershipCredentialData,
    claimedAt: row.claimedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Super Admin operating the simulated Registry signs an ownership Credential for `clientAddress`. */
export async function issueOwnershipCredential(
  token: string | null | undefined,
  input: z.input<typeof issueSchema>
): Promise<IssuedOwnershipCredential> {
  await requireSuperAdmin(token);
  const { criteria, ...fields } = issueSchema.parse(input);
  const credential = await signOwnershipCredential(fields);
  const row = await prisma.ownershipCredential.create({
    data: {
      clientAddress: credential.clientAddress,
      category: credential.category,
      expiresAt: new Date(credential.expiry * 1000),
      criteria,
      data: { ...credential },
    },
  });
  return toIssued(row);
}

export async function listIssuedOwnershipCredentials(
  token: string | null | undefined
): Promise<IssuedOwnershipCredential[]> {
  await requireSuperAdmin(token);
  const rows = await prisma.ownershipCredential.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map(toIssued);
}

function clientCredentialsWhere(address: `0x${string}`) {
  return { clientAddress: address, expiresAt: { gt: new Date() } };
}

/** The session Client's unexpired Credentials. Read-only, so safe during render. */
export async function listClientOwnershipCredentials(
  token: string | null | undefined
): Promise<IssuedOwnershipCredential[]> {
  const session = await requireAuthSession(token);
  const rows = await prisma.ownershipCredential.findMany({
    where: clientCredentialsWhere(session.address),
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toIssued);
}

/** Marks the session Client's unexpired Credentials as claimed (downloaded) on first download. */
export async function claimOwnershipCredentials(token: string | null | undefined): Promise<void> {
  const session = await requireAuthSession(token);
  await prisma.ownershipCredential.updateMany({
    where: { ...clientCredentialsWhere(session.address), claimedAt: null },
    data: { claimedAt: new Date() },
  });
}

/** `JobMarket.categoryPrice` in mEURC base units. */
export async function getCategoryPrice(category: number): Promise<bigint> {
  return getPublicClient().readContract({
    address: getJobMarketAddress(),
    abi: jobMarketAbi,
    functionName: "categoryPrice",
    args: [category],
  });
}

/** Registry public key that `JobMarket` enforces, as 32-byte hex (for display). */
export async function getOnChainRegistryKey(): Promise<RegistryPublicKey> {
  const client = getPublicClient();
  const address = getJobMarketAddress();
  const [ax, ay] = await Promise.all([
    client.readContract({ address, abi: jobMarketAbi, functionName: "registryAx" }),
    client.readContract({ address, abi: jobMarketAbi, functionName: "registryAy" }),
  ]);
  return { ax: toHex(ax, { size: 32 }), ay: toHex(ay, { size: 32 }) };
}
