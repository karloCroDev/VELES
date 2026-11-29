import { SiweMessage } from "siwe";
import { getAddress, http } from "viem";
import { anvil, sepolia } from "viem/chains";
import { createConfig } from "wagmi";
import { injected } from "wagmi/connectors";

export const ANVIL_CHAIN_ID = anvil.id;
export const SEPOLIA_CHAIN_ID = sepolia.id;
export const SUPPORTED_CHAINS = [anvil, sepolia] as const;

export const ANVIL_DEFAULT_RPC_URL = "http://127.0.0.1:8545";
export const SEPOLIA_DEFAULT_RPC_URL =
  "https://ethereum-sepolia-rpc.publicnode.com";

export type SupportedChainId = typeof ANVIL_CHAIN_ID | typeof SEPOLIA_CHAIN_ID;

export interface ChainMetadata {
  id: number | null;
  name: string;
  isSupported: boolean;
  rpcUrl: string | null;
  blockExplorerUrl: string | null;
}

export interface SiweMessageBuildResult {
  domain: string;
  address: `0x${string}`;
  statement: string;
  uri: string;
  version: "1";
  chainId: number;
  nonce: string;
  issuedAt: string;
  message: string;
}

export function isSupportedChainId(
  chainId: number | undefined | null
): chainId is SupportedChainId {
  return chainId === ANVIL_CHAIN_ID || chainId === SEPOLIA_CHAIN_ID;
}

export function getConfiguredAnvilRpcUrl(): string {
  if (Number(process.env.NEXT_PUBLIC_CHAIN_ID) === SEPOLIA_CHAIN_ID) {
    return ANVIL_DEFAULT_RPC_URL;
  }
  return process.env.NEXT_PUBLIC_RPC_URL?.trim() || ANVIL_DEFAULT_RPC_URL;
}

export function getConfiguredSepoliaRpcUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
  if (explicit) return explicit;
  if (Number(process.env.NEXT_PUBLIC_CHAIN_ID) === SEPOLIA_CHAIN_ID) {
    const rpc = process.env.NEXT_PUBLIC_RPC_URL?.trim();
    if (rpc) return rpc;
  }
  return SEPOLIA_DEFAULT_RPC_URL;
}

export function getChainMetadata(
  chainId: number | undefined | null
): ChainMetadata {
  if (chainId === ANVIL_CHAIN_ID) {
    return {
      id: ANVIL_CHAIN_ID,
      name: "Anvil Local",
      isSupported: true,
      rpcUrl: getConfiguredAnvilRpcUrl(),
      blockExplorerUrl: null,
    };
  }

  if (chainId === SEPOLIA_CHAIN_ID) {
    return {
      id: SEPOLIA_CHAIN_ID,
      name: "Sepolia Testnet",
      isSupported: true,
      rpcUrl: getConfiguredSepoliaRpcUrl(),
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

export function buildSiweMessageParams(params: {
  address: string;
  chainId: number;
  nonce: string;
  domain?: string;
  uri?: string;
}): SiweMessageBuildResult {
  const checksumAddress = normalizeWalletAddress(params.address);
  const domain = params.domain || "localhost:3000";
  const uri = params.uri || "http://localhost:3000";
  const statement = "Sign in with Ethereum to VELES (ProcjenaLink).";
  const version = "1" as const;
  const issuedAt = new Date().toISOString();

  const siweMessage = new SiweMessage({
    domain,
    address: checksumAddress,
    statement,
    uri,
    version,
    chainId: params.chainId,
    nonce: params.nonce,
    issuedAt,
  });

  return {
    domain,
    address: checksumAddress,
    statement,
    uri,
    version,
    chainId: params.chainId,
    nonce: params.nonce,
    issuedAt,
    message: siweMessage.prepareMessage(),
  };
}

export function createVelesWagmiConfig() {
  const anvilRpcUrl = getConfiguredAnvilRpcUrl();
  const sepoliaRpcUrl = getConfiguredSepoliaRpcUrl();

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
