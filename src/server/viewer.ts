import type { AssessorApplicationStatus } from "@prisma/client";
import { hasSuperAdminRole } from "@/server/chain";
import { prisma } from "@/server/db";
import { getSessionFromToken } from "@/server/siwe-session";

/** Where the signed-in wallet stands in Assessor onboarding. */
export type AssessorOnboardingStatus = "none" | "pending" | "approved" | "registered";

export interface ViewerRoles {
  /** Signed-in SIWE address, or null when signed out. */
  address: `0x${string}` | null;
  isSuperAdmin: boolean;
  assessorStatus: AssessorOnboardingStatus;
}

const SIGNED_OUT: ViewerRoles = { address: null, isSuperAdmin: false, assessorStatus: "none" };

/** A rejected application counts as "none": the Assessor may apply again. */
export function toAssessorStatus(
  latestApplication: AssessorApplicationStatus | null,
  registeredActive: boolean
): AssessorOnboardingStatus {
  if (registeredActive) return "registered";
  if (latestApplication === "APPROVED") return "approved";
  if (latestApplication === "PENDING") return "pending";
  return "none";
}

/** Assessor app entry: wallet sign-in, then application, then on-chain registration, then offers. */
export function assessorHomeHref(roles: ViewerRoles): string {
  if (!roles.address) return "/assessor/wallet";
  switch (roles.assessorStatus) {
    case "registered":
      return "/assessor/offers";
    case "pending":
    case "approved":
      return "/assessor/register";
    default:
      return "/assessor/apply";
  }
}

/** Default app for a signed-in wallet: Super Admin, then Assessor (any progress), then Client. */
export function viewerHomeHref(roles: ViewerRoles): string {
  if (roles.isSuperAdmin) return "/admin";
  if (roles.assessorStatus !== "none") return assessorHomeHref(roles);
  return "/client";
}

/** Super Admin on either contract; a missing or unreachable chain reads as no role. */
async function isSuperAdmin(address: `0x${string}`): Promise<boolean> {
  const checks = await Promise.allSettled([
    hasSuperAdminRole(address, "JobMarket"),
    hasSuperAdminRole(address, "AssessorRegistry"),
  ]);
  return checks.some((c) => c.status === "fulfilled" && c.value);
}

/** Roles of the SIWE session behind `token`, for routing and UI hints. Authorization stays in each action. */
export async function getViewerRoles(token: string | null | undefined): Promise<ViewerRoles> {
  const session = await getSessionFromToken(token);
  if (!session) return SIGNED_OUT;

  const [superAdmin, application, assessor] = await Promise.all([
    isSuperAdmin(session.address),
    prisma.assessorApplication.findFirst({
      where: { walletAddress: session.address },
      orderBy: { createdAt: "desc" },
      select: { status: true },
    }),
    prisma.assessor.findUnique({ where: { walletAddress: session.address }, select: { active: true } }),
  ]);

  return {
    address: session.address,
    isSuperAdmin: superAdmin,
    assessorStatus: toAssessorStatus(application?.status ?? null, assessor?.active ?? false),
  };
}
