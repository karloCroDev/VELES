import { createPublicClient, getAddress, http, isAddress, parseAbi } from "viem";
import { anvil, sepolia } from "viem/chains";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { jobMarketAbi } from "@/lib/job-market";
import { ANVIL_DEFAULT_RPC_URL, SEPOLIA_DEFAULT_RPC_URL } from "@/lib/web3-config";

export interface PlatformWindows {
  waveWindow: number;
  acceptWindow: number;
  reportWindow: number;
  autoReleaseWindow: number;
}

export interface PlatformConfig extends PlatformWindows {
  feeBps: number;
  treasury: `0x${string}`;
}

export interface PlatformPublicKeys {
  issuerAx: bigint;
  issuerAy: bigint;
  registryAx: bigint;
  registryAy: bigint;
}

/** Server-side RPC client for the configured chain (`CHAIN_ID`), read per call. */
export function getPublicClient() {
  if (Number(process.env.CHAIN_ID) === sepolia.id) {
    return createPublicClient({
      chain: sepolia,
      transport: http(process.env.SEPOLIA_RPC_URL || SEPOLIA_DEFAULT_RPC_URL),
    });
  }
  return createPublicClient({ chain: anvil, transport: http(process.env.ANVIL_RPC_URL || ANVIL_DEFAULT_RPC_URL) });
}

export function getJobMarketAddress(): `0x${string}` {
  const value = process.env.JOB_MARKET_ADDRESS?.trim() ?? "";
  if (!isAddress(value)) {
    throw new Error("JOB_MARKET_ADDRESS is not configured");
  }
  return getAddress(value);
}

export function getAssessorRegistryAddress(): `0x${string}` {
  const value = process.env.ASSESSOR_REGISTRY_ADDRESS?.trim() ?? "";
  if (!isAddress(value)) {
    throw new Error("ASSESSOR_REGISTRY_ADDRESS is not configured");
  }
  return getAddress(value);
}

/** `JobMarket.feeBps`: the platform fee on the Assessor share, in basis points. */
export async function readFeeBps(): Promise<number> {
  const feeBps = await getPublicClient().readContract({
    address: getJobMarketAddress(),
    abi: jobMarketAbi,
    functionName: "feeBps",
  });
  return Number(feeBps);
}

/** On-chain `JobMarket` lifecycle windows (seconds). */
export async function readPlatformWindows(): Promise<PlatformWindows> {
  const client = getPublicClient();
  const address = getJobMarketAddress();
  const [waveWindow, acceptWindow, reportWindow, autoReleaseWindow] = await Promise.all([
    client.readContract({ address, abi: jobMarketAbi, functionName: "waveWindow" }),
    client.readContract({ address, abi: jobMarketAbi, functionName: "acceptWindow" }),
    client.readContract({ address, abi: jobMarketAbi, functionName: "reportWindow" }),
    client.readContract({ address, abi: jobMarketAbi, functionName: "autoReleaseWindow" }),
  ]);
  return {
    waveWindow: Number(waveWindow),
    acceptWindow: Number(acceptWindow),
    reportWindow: Number(reportWindow),
    autoReleaseWindow: Number(autoReleaseWindow),
  };
}

/** Full on-chain `JobMarket` platform configuration: fee, treasury, and lifecycle windows. */
export async function readPlatformConfig(): Promise<PlatformConfig> {
  const client = getPublicClient();
  const address = getJobMarketAddress();
  const [feeBps, treasury, windows] = await Promise.all([
    client.readContract({ address, abi: jobMarketAbi, functionName: "feeBps" }),
    client.readContract({ address, abi: jobMarketAbi, functionName: "treasury" }),
    readPlatformWindows(),
  ]);
  return {
    feeBps: Number(feeBps),
    treasury: getAddress(treasury),
    ...windows,
  };
}

/** On-chain `JobMarket.categoryPrice` for all 14 asset categories (bits 0–13), in mEURC micro-units. */
export async function readAllCategoryPrices(): Promise<Record<number, bigint>> {
  const client = getPublicClient();
  const address = getJobMarketAddress();
  const entries = await Promise.all(
    ASSET_CATEGORIES.map(async ({ bit }) => {
      const price = await client.readContract({
        address,
        abi: jobMarketAbi,
        functionName: "categoryPrice",
        args: [bit],
      });
      return [bit, price] as const;
    })
  );
  return Object.fromEntries(entries);
}

/** On-chain EdDSA public keys of the Issuer (`AssessorRegistry`) and Registry (`JobMarket`). */
export async function readPublicKeys(): Promise<PlatformPublicKeys> {
  const client = getPublicClient();
  const registry = getAssessorRegistryAddress();
  const jobMarket = getJobMarketAddress();
  const [issuerAx, issuerAy, registryAx, registryAy] = await Promise.all([
    client.readContract({ address: registry, abi: assessorRegistryAbi, functionName: "issuerAx" }),
    client.readContract({ address: registry, abi: assessorRegistryAbi, functionName: "issuerAy" }),
    client.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "registryAx" }),
    client.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "registryAy" }),
  ]);
  return { issuerAx, issuerAy, registryAx, registryAy };
}

/** OpenZeppelin AccessControl reads shared by JobMarket and AssessorRegistry. */
const accessControlAbi = parseAbi([
  "function SUPER_ADMIN() view returns (bytes32)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
]);

/**
 * Checks `hasRole(SUPER_ADMIN, address)` on the contract that governs the action: JobMarket
 * (Registry Credentials, prices) or AssessorRegistry (Assessor review, revocation, Issuer key).
 */
export async function hasSuperAdminRole(
  address: `0x${string}`,
  contract: "JobMarket" | "AssessorRegistry" = "JobMarket"
): Promise<boolean> {
  const client = getPublicClient();
  const target = contract === "JobMarket" ? getJobMarketAddress() : getAssessorRegistryAddress();
  const role = await client.readContract({ address: target, abi: accessControlAbi, functionName: "SUPER_ADMIN" });
  return client.readContract({ address: target, abi: accessControlAbi, functionName: "hasRole", args: [role, address] });
}
