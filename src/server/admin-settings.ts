import { toHex } from "viem";
import { hasSuperAdminRole } from "@/server/chain";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { SuperAdminRequiredError } from "@/server/registry";
import { getRegistryPublicKey } from "@/server/registry-eddsa";
import { requireAuthSession } from "@/server/siwe-session";

export interface ServerEddsaKeyStatus {
  configured: boolean;
  /** Decimal string coordinates (circuit / uint256 format), or null if unconfigured. */
  ax: string | null;
  ay: string | null;
  /** 32-byte `0x`-prefixed hex representation for display/comparison, or null if unconfigured. */
  axHex: `0x${string}` | null;
  ayHex: `0x${string}` | null;
  /** Human-readable status error when the server key is missing or malformed. */
  error: string | null;
}

export interface ServerEddsaKeys {
  issuer: ServerEddsaKeyStatus;
  registry: ServerEddsaKeyStatus;
}

async function resolvePublicKey(
  envName: "ISSUER_EDDSA_PRIVATE_KEY" | "REGISTRY_EDDSA_PRIVATE_KEY",
  load: () => Promise<{ ax: string; ay: string }>
): Promise<ServerEddsaKeyStatus> {
  try {
    const { ax, ay } = await load();
    return {
      configured: true,
      ax,
      ay,
      axHex: toHex(BigInt(ax), { size: 32 }),
      ayHex: toHex(BigInt(ay), { size: 32 }),
      error: null,
    };
  } catch {
    return {
      configured: false,
      ax: null,
      ay: null,
      axHex: null,
      ayHex: null,
      error: `${envName} nije konfiguriran ili nije valjan 32-bajtni hex ključ na poslužitelju.`,
    };
  }
}

/**
 * Returns the Issuer and Registry BabyJubJub public keys derived from the server's `.env` keys.
 * Requires a valid SIWE session whose wallet holds `SUPER_ADMIN` on `JobMarket` or `AssessorRegistry`.
 */
export async function getServerEddsaKeys(token: string | null | undefined): Promise<ServerEddsaKeys> {
  const session = await requireAuthSession(token);
  const [jobMarketAdmin, assessorRegistryAdmin] = await Promise.allSettled([
    hasSuperAdminRole(session.address, "JobMarket"),
    hasSuperAdminRole(session.address, "AssessorRegistry"),
  ]);
  const isJobMarketAdmin = jobMarketAdmin.status === "fulfilled" && jobMarketAdmin.value;
  const isAssessorRegistryAdmin = assessorRegistryAdmin.status === "fulfilled" && assessorRegistryAdmin.value;

  if (!isJobMarketAdmin && !isAssessorRegistryAdmin) {
    if (jobMarketAdmin.status === "rejected" && assessorRegistryAdmin.status === "rejected") {
      throw jobMarketAdmin.reason;
    }
    throw new SuperAdminRequiredError();
  }

  const [issuer, registry] = await Promise.all([
    resolvePublicKey("ISSUER_EDDSA_PRIVATE_KEY", () => getIssuerPublicKey()),
    resolvePublicKey("REGISTRY_EDDSA_PRIVATE_KEY", () => getRegistryPublicKey()),
  ]);

  return { issuer, registry };
}
