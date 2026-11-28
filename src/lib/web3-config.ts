import { getAddress, http } from "viem";
import { anvil, sepolia } from "viem/chains";
import { createConfig } from "wagmi";
import { injected } from "wagmi/connectors";

export const ANVIL_CHAIN_ID = anvil.id;
export const SEPOLIA_CHAIN_ID = sepolia.id;
export const SUPPORTED_CHAINS = [anvil, sepolia] as const;

export type SupportedChainId = typeof ANVIL_CHAIN_ID | typeof SEPOLIA_CHAIN_ID;

export interface ChainMetadata {
  id: number | null;
  name: string;
  isSupported: boolean;
  rpcUrl: string | null;
  blockExplorerUrl: string | null;
}

export function isSupportedChainId(
  chainId: number | undefined | null
): chainId is SupportedChainId {
  return chainId === ANVIL_CHAIN_ID || chainId === SEPOLIA_CHAIN_ID;
}

export function getChainMetadata(
  chainId: number | undefined | null
): ChainMetadata {
  if (chainId === ANVIL_CHAIN_ID) {
    return {
      id: ANVIL_CHAIN_ID,
      name: "Anvil Local",
      isSupported: true,
      rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545",
      blockExplorerUrl: null,
    };
  }

  if (chainId === SEPOLIA_CHAIN_ID) {
    return {
      id: SEPOLIA_CHAIN_ID,
      name: "Sepolia Testnet",
      isSupported: true,
      rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
      blockExplorerUrl: "https://sepolia.etherscan.io",
    };
  }

  return {
    id: chainId ?? null,
    name: "Unsupported Network",
    isSupported: false,
    rpcUrl: null,
    blockExplorerUrl: null,
  };
}

export function normalizeWalletAddress(address: string): `0x${string}` {
  return getAddress(address.trim());
}

export function formatWalletAddress(
  address: string | undefined | null
): string {
  if (!address || typeof address !== "string") {
    return "";
  }
  try {
    const checksummed = normalizeWalletAddress(address);
    return `${checksummed.slice(0, 6)}...${checksummed.slice(-4)}`;
  } catch {
    return "";
  }
}

export function createVelesWagmiConfig() {
  const anvilRpcUrl =
    process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545";
  const sepoliaRpcUrl = "https://ethereum-sepolia-rpc.publicnode.com";

  return createConfig({
    chains: SUPPORTED_CHAINS,
    connectors: [injected()],
    ssr: true,
    transports: {
      [anvil.id]: http(anvilRpcUrl),
      [sepolia.id]: http(sepoliaRpcUrl),
    },
  });
}

export const wagmiConfig = createVelesWagmiConfig();
