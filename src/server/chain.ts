import { createPublicClient, getAddress, http, isAddress } from "viem";
import { anvil, sepolia } from "viem/chains";
import { ANVIL_DEFAULT_RPC_URL, SEPOLIA_DEFAULT_RPC_URL } from "@/lib/web3-config";
import { jobMarketAbi } from "@/lib/job-market";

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

/** Checks `JobMarket.hasRole(SUPER_ADMIN, address)` on chain. */
export async function hasSuperAdminRole(address: `0x${string}`): Promise<boolean> {
  const client = getPublicClient();
  const jobMarket = getJobMarketAddress();
  const role = await client.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "SUPER_ADMIN" });
  return client.readContract({ address: jobMarket, abi: jobMarketAbi, functionName: "hasRole", args: [role, address] });
}
