import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { SNARK_SCALAR_FIELD, type OwnershipCredentialData } from "@/lib/ownership-credential";
import { hasSuperAdminRole } from "@/server/chain";
import { prisma } from "@/server/db";
import { signOwnershipCredential } from "@/server/registry-signer";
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

/** Highest asset category bit index (`ASSET_CATEGORIES` has 14 entries; JobMarket prices bits 0-13). */
const MAX_CATEGORY = 13;

const issueSchema = z.object({
  owner: z
    .string()
    .refine((v) => isAddress(v), "Invalid owner address")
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

export async function requireSuperAdmin(token: string | null | undefined): Promise<AuthenticatedSession> {
  const session = await requireAuthSession(token);
  if (!(await hasSuperAdminRole(session.address))) {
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

/** Super Admin operating the simulated Registry signs an ownership Credential for `owner`. */
export async function issueOwnershipCredential(
  token: string | null | undefined,
  input: z.input<typeof issueSchema>
): Promise<IssuedOwnershipCredential> {
  await requireSuperAdmin(token);
  const { criteria, ...fields } = issueSchema.parse(input);
  const credential = await signOwnershipCredential(fields);
  const row = await prisma.ownershipCredential.create({
    data: {
      ownerAddress: credential.owner,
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

/** The Client downloads their unexpired Credentials; first download marks them claimed. */
export async function claimOwnershipCredentials(
  token: string | null | undefined
): Promise<IssuedOwnershipCredential[]> {
  const session = await requireAuthSession(token);
  const where = { ownerAddress: session.address, expiresAt: { gt: new Date() } };
  await prisma.ownershipCredential.updateMany({ where: { ...where, claimedAt: null }, data: { claimedAt: new Date() } });
  const rows = await prisma.ownershipCredential.findMany({ where, orderBy: { createdAt: "desc" } });
  return rows.map(toIssued);
}
