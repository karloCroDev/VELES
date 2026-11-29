import type { Assessor, AssessorApplication } from "@prisma/client";
import { getAddress, isAddressEqual, isHash, parseEventLogs } from "viem";
import { z } from "zod";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { encodeAssessorName, hashLicence, type IssuedAssessorCredential } from "@/lib/assessor-credential";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { SNARK_SCALAR_FIELD } from "@/lib/ownership-credential";
import { geocode } from "@/server/adapters/nominatim";
import { getAssessorRegistryAddress, getPublicClient } from "@/server/chain";
import { prisma } from "@/server/db";
import { signAssessorCredential } from "@/server/issuer-eddsa";
import { requireSuperAdmin } from "@/server/registry";
import { requireAuthSession } from "@/server/siwe-session";

export class BaseLocationNotFoundError extends Error {
  readonly status = 422;

  constructor(message = "Base location could not be geocoded") {
    super(message);
    this.name = "BaseLocationNotFoundError";
  }
}

export class ApplicationStateError extends Error {
  readonly status = 409;

  constructor(message: string) {
    super(message);
    this.name = "ApplicationStateError";
  }
}

export class ApplicationNotFoundError extends Error {
  readonly status = 404;

  constructor(message = "Assessor application not found") {
    super(message);
    this.name = "ApplicationNotFoundError";
  }
}

/** All 14 asset category bits. */
const ALL_CATEGORIES = 2 ** ASSET_CATEGORIES.length - 1;

export const applicationSchema = z.object({
  // One field element in the circuit: at most 31 UTF-8 bytes.
  name: z
    .string()
    .trim()
    .min(2)
    .refine((v) => new TextEncoder().encode(v).length <= 31, "Name must be at most 31 UTF-8 bytes"),
  email: z.string().trim().email(),
  phone: z.string().trim().regex(/^\+?[\d ()/-]{6,20}$/, "Invalid phone number"),
  baseLocation: z.string().trim().min(3).max(200),
  categories: z.number().int().min(1).max(ALL_CATEGORIES),
  // `hashLicence` packs up to 93 UTF-8 bytes.
  licenceNumber: z
    .string()
    .trim()
    .min(3)
    .refine((v) => new TextEncoder().encode(v).length <= 93, "Licence number too long"),
  licenceCid: z.string().trim().regex(/^[A-Za-z0-9]{8,100}$/, "Invalid IPFS CID"),
  // Raw AES-256 key: 32 bytes = 44 base64 characters.
  licenceKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "Invalid AES-256 key"),
  assessorCommitment: z
    .string()
    .regex(/^\d{1,78}$/)
    .refine((v) => BigInt(v) < SNARK_SCALAR_FIELD, "assessorCommitment must be a field element"),
});

/** Application as shown to Super Admins (excludes the licence number and document key). */
export interface AssessorApplicationView {
  id: string;
  walletAddress: string;
  name: string;
  email: string;
  phone: string;
  baseLocation: string;
  latitude: number;
  longitude: number;
  categories: number;
  licenceCid: string;
  status: AssessorApplication["status"];
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

function toView(row: AssessorApplication): AssessorApplicationView {
  return {
    id: row.id,
    walletAddress: row.walletAddress,
    name: row.name,
    email: row.email,
    phone: row.phone,
    baseLocation: row.baseLocation,
    latitude: row.latitude,
    longitude: row.longitude,
    categories: row.categories,
    licenceCid: row.licenceCid,
    status: row.status,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

/** The session address applies as an Assessor. The base location must geocode (the Matcher needs it). */
export async function submitAssessorApplication(
  token: string | null | undefined,
  input: z.input<typeof applicationSchema>
): Promise<AssessorApplicationView> {
  const session = await requireAuthSession(token);
  const fields = applicationSchema.parse(input);
  if (await prisma.assessorApplication.count({ where: { walletAddress: session.address, status: "PENDING" } })) {
    throw new ApplicationStateError("An application is already pending for this address");
  }
  const point = await geocode(fields.baseLocation);
  if (!point) {
    throw new BaseLocationNotFoundError();
  }
  const row = await prisma.assessorApplication.create({
    data: { ...fields, walletAddress: session.address, latitude: point.lat, longitude: point.lon },
  });
  return toView(row);
}

export async function listAssessorApplications(token: string | null | undefined): Promise<AssessorApplicationView[]> {
  await requireSuperAdmin(token, "AssessorRegistry");
  const rows = await prisma.assessorApplication.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map(toView);
}

/** CID and AES key of the encrypted licence document; the Super Admin's browser decrypts it. */
export async function getAssessorApplicationDocument(
  token: string | null | undefined,
  applicationId: string
): Promise<{ licenceCid: string; licenceKey: string }> {
  await requireSuperAdmin(token, "AssessorRegistry");
  const row = await prisma.assessorApplication.findUnique({
    where: { id: applicationId },
    select: { licenceCid: true, licenceKey: true },
  });
  if (!row) throw new ApplicationNotFoundError();
  return row;
}

const ONE_YEAR_SECONDS = 365 * 24 * 3600;

export const approveSchema = z.object({
  applicationId: z.string().min(1),
  expiry: z
    .number()
    .int()
    .refine((v) => v > Math.floor(Date.now() / 1000), "Credential expiry must be in the future")
    .refine((v) => v < 2 ** 63, "Credential expiry too large")
    .optional(),
});

export const rejectSchema = z.object({
  applicationId: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
});

async function findPending(applicationId: string): Promise<AssessorApplication> {
  const row = await prisma.assessorApplication.findUnique({ where: { id: applicationId } });
  if (!row) throw new ApplicationNotFoundError();
  if (row.status !== "PENDING") {
    throw new ApplicationStateError("Application is not pending");
  }
  return row;
}

/**
 * Signs the Issuer Credential (licenceHash computed here; the licence number never leaves the
 * server) and records the Assessor's contact data and base location for the Matcher.
 */
export async function approveAssessorApplication(
  token: string | null | undefined,
  input: z.input<typeof approveSchema>
): Promise<AssessorApplicationView> {
  const session = await requireSuperAdmin(token, "AssessorRegistry");
  const { applicationId, expiry } = approveSchema.parse(input);
  const row = await findPending(applicationId);
  const credential = await signAssessorCredential({
    name: row.name,
    categories: row.categories,
    expiry: expiry ?? Math.floor(Date.now() / 1000) + ONE_YEAR_SECONDS,
    licenceHash: await hashLicence(row.licenceNumber),
    assessorCommitment: row.assessorCommitment,
  });
  const assessor = {
    commitmentHash: row.assessorCommitment,
    name: row.name,
    email: row.email,
    phone: row.phone,
    baseLocation: row.baseLocation,
    latitude: row.latitude,
    longitude: row.longitude,
    categories: row.categories,
  };
  const [updated] = await prisma.$transaction([
    prisma.assessorApplication.update({
      where: { id: row.id, status: "PENDING" },
      data: { status: "APPROVED", credential: { ...credential }, reviewedBy: session.address, reviewedAt: new Date() },
    }),
    prisma.assessor.upsert({
      where: { walletAddress: row.walletAddress },
      update: assessor,
      create: { walletAddress: row.walletAddress, ...assessor },
    }),
  ]);
  return toView(updated);
}

export async function rejectAssessorApplication(
  token: string | null | undefined,
  input: z.input<typeof rejectSchema>
): Promise<AssessorApplicationView> {
  const session = await requireSuperAdmin(token, "AssessorRegistry");
  const { applicationId, reason } = rejectSchema.parse(input);
  await findPending(applicationId);
  const updated = await prisma.assessorApplication.update({
    where: { id: applicationId, status: "PENDING" },
    data: { status: "REJECTED", rejectionReason: reason ?? null, reviewedBy: session.address, reviewedAt: new Date() },
  });
  return toView(updated);
}

/** The session address's latest application, with its Credential once approved. */
export async function getOwnAssessorApplication(
  token: string | null | undefined
): Promise<(AssessorApplicationView & { credential: IssuedAssessorCredential | null }) | null> {
  const session = await requireAuthSession(token);
  const row = await prisma.assessorApplication.findFirst({
    where: { walletAddress: session.address },
    orderBy: { createdAt: "desc" },
  });
  return row && { ...toView(row), credential: (row.credential as IssuedAssessorCredential | null) ?? null };
}

const txHashSchema = z.string().refine((v) => isHash(v), "Invalid transaction hash") as z.ZodType<`0x${string}`>;

/** The first `eventName` log the configured AssessorRegistry emitted in a successful transaction. */
async function registryEvent<E extends "AssessorRegistered" | "AssessorRevoked">(txHash: string, eventName: E) {
  const hash = txHashSchema.parse(txHash);
  const registry = getAssessorRegistryAddress();
  const receipt = await getPublicClient().getTransactionReceipt({ hash });
  const [event] =
    receipt.status === "success"
      ? parseEventLogs({
          abi: assessorRegistryAbi,
          eventName,
          logs: receipt.logs.filter((log) => isAddressEqual(log.address, registry)),
        })
      : [];
  if (!event) {
    throw new Error(`Transaction did not emit ${eventName} from AssessorRegistry`);
  }
  return { hash, event };
}

/**
 * Verifies an `AssessorRegistry.register` receipt and marks the session address's approved
 * Assessor active. Repeat calls are idempotent.
 */
export async function recordAssessorRegistration(token: string | null | undefined, txHash: string): Promise<Assessor> {
  const session = await requireAuthSession(token);
  const { hash, event } = await registryEvent(txHash, "AssessorRegistered");
  if (!isAddressEqual(event.args.assessor, session.address)) {
    throw new Error("Only the Assessor can record their own registration");
  }
  const assessor = await prisma.assessor.findUnique({ where: { walletAddress: session.address } });
  const approved = await prisma.assessorApplication.count({
    where: { walletAddress: session.address, status: "APPROVED" },
  });
  if (
    !assessor ||
    !approved ||
    event.args.categories !== BigInt(assessor.categories) ||
    event.args.name !== BigInt(encodeAssessorName(assessor.name))
  ) {
    throw new ApplicationStateError("Registration does not match an approved Assessor application");
  }
  return prisma.assessor.update({
    where: { id: assessor.id },
    data: {
      active: true,
      registrationTxHash: hash,
      registeredAt: assessor.registrationTxHash === hash ? assessor.registeredAt : new Date(),
      revocationTxHash: null,
      revocationReason: null,
      revokedAt: null,
    },
  });
}

/** Super Admin only: verifies a `revokeAssessor` receipt and stores the reason. */
export async function recordAssessorRevocation(token: string | null | undefined, txHash: string): Promise<Assessor> {
  await requireSuperAdmin(token, "AssessorRegistry");
  const { hash, event } = await registryEvent(txHash, "AssessorRevoked");
  return prisma.assessor.update({
    where: { walletAddress: getAddress(event.args.assessor) },
    data: { active: false, revocationTxHash: hash, revocationReason: event.args.reason, revokedAt: new Date() },
  });
}

/**
 * Active Assessors certified for an asset category bit index whose `AssessorRegistry.isEligible`
 * holds on chain (also drops expired and not-yet-recorded revocations). Server-only, for the Matcher.
 */
export async function listEligibleAssessors(category: number): Promise<Assessor[]> {
  const bit = z.number().int().min(0).max(ASSET_CATEGORIES.length - 1).parse(category);
  const candidates = (
    await prisma.assessor.findMany({ where: { active: true }, orderBy: { registeredAt: "asc" } })
  ).filter((a) => (a.categories & (1 << bit)) !== 0);
  const client = getPublicClient();
  const registry = getAssessorRegistryAddress();
  const eligible = await Promise.all(
    candidates.map((a) =>
      client.readContract({
        address: registry,
        abi: assessorRegistryAbi,
        functionName: "isEligible",
        args: [getAddress(a.walletAddress), bit],
      })
    )
  );
  return candidates.filter((_, i) => eligible[i]);
}

/** Assessor as shown to Super Admins, with the `AssessorRegistry.getAssessor` record. */
export interface AssessorView {
  walletAddress: `0x${string}`;
  name: string;
  email: string;
  categories: number;
  active: boolean;
  registeredAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  onChain: { active: boolean; expiry: number; completedJobs: number; disputedJobs: number; missedJobs: number };
}

/** Super Admin only: every approved Assessor, newest first, with its on-chain status. */
export async function listAssessors(token: string | null | undefined): Promise<AssessorView[]> {
  await requireSuperAdmin(token, "AssessorRegistry");
  const rows = await prisma.assessor.findMany({ orderBy: { createdAt: "desc" } });
  const client = getPublicClient();
  const registry = getAssessorRegistryAddress();
  return Promise.all(
    rows.map(async (row) => {
      const walletAddress = getAddress(row.walletAddress);
      const record = await client.readContract({
        address: registry,
        abi: assessorRegistryAbi,
        functionName: "getAssessor",
        args: [walletAddress],
      });
      return {
        walletAddress,
        name: row.name,
        email: row.email,
        categories: row.categories,
        active: row.active,
        registeredAt: row.registeredAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        revocationReason: row.revocationReason,
        onChain: {
          active: record.active,
          expiry: Number(record.expiry),
          completedJobs: Number(record.completedJobs),
          disputedJobs: Number(record.disputedJobs),
          missedJobs: Number(record.missedJobs),
        },
      };
    })
  );
}
