import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANVIL_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
  SUPPORTED_CHAINS,
  createVelesWagmiConfig,
  formatWalletAddress,
  getChainMetadata,
  isSupportedChainId,
  normalizeWalletAddress,
} from "@/lib/web3-config";
import { deriveWalletViewState } from "@/components/wallet-status-bar";
import { prisma } from "@/server/db";

describe("web3-config chain validation and metadata", () => {
  it("recognizes Anvil (31337) and Sepolia (11155111) as supported chains and rejects unsupported chain IDs", () => {
    expect(ANVIL_CHAIN_ID).toBe(31337);
    expect(SEPOLIA_CHAIN_ID).toBe(11155111);
    expect(SUPPORTED_CHAINS.map((chain) => chain.id)).toEqual([31337, 11155111]);

    expect(isSupportedChainId(31337)).toBe(true);
    expect(isSupportedChainId(11155111)).toBe(true);
    expect(isSupportedChainId(1)).toBe(false);
    expect(isSupportedChainId(137)).toBe(false);
    expect(isSupportedChainId(null)).toBe(false);
    expect(isSupportedChainId(undefined)).toBe(false);
  });

  it("returns accurate chain metadata for Anvil, Sepolia, and unsupported networks", () => {
    const anvilMeta = getChainMetadata(31337);
    expect(anvilMeta).toEqual({
      id: 31337,
      name: "Anvil Local",
      isSupported: true,
      rpcUrl: "http://127.0.0.1:8545",
      blockExplorerUrl: null,
    });

    const sepoliaMeta = getChainMetadata(11155111);
    expect(sepoliaMeta).toEqual({
      id: 11155111,
      name: "Sepolia Testnet",
      isSupported: true,
      rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
      blockExplorerUrl: "https://sepolia.etherscan.io",
    });

    const unsupportedMeta = getChainMetadata(1);
    expect(unsupportedMeta).toEqual({
      id: 1,
      name: "Unsupported Network",
      isSupported: false,
      rpcUrl: null,
      blockExplorerUrl: null,
    });
  });

  it("normalizes wallet addresses to EIP-55 checksum format and formats shortened display strings", () => {
    const rawLower = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";
    const checksummed = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

    expect(normalizeWalletAddress(rawLower)).toBe(checksummed);
    expect(formatWalletAddress(rawLower)).toBe("0x7099...79C8");
    expect(formatWalletAddress(checksummed)).toBe("0x7099...79C8");
    expect(formatWalletAddress("")).toBe("");
    expect(formatWalletAddress(null)).toBe("");
    expect(formatWalletAddress(undefined)).toBe("");
    expect(formatWalletAddress("not-an-address")).toBe("");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("configures wagmi with Anvil (31337) and Sepolia (11155111) chains", () => {
    const config = createVelesWagmiConfig();
    expect(config.chains.map((chain) => chain.id)).toEqual([31337, 11155111]);
  });

  it("uses NEXT_PUBLIC_SEPOLIA_RPC_URL for Sepolia metadata and wagmi transport", () => {
    vi.stubEnv("NEXT_PUBLIC_SEPOLIA_RPC_URL", "https://sepolia.alchemy.test/v2/key");
    vi.stubEnv("NEXT_PUBLIC_RPC_URL", "http://127.0.0.1:9545");

    expect(getChainMetadata(SEPOLIA_CHAIN_ID).rpcUrl).toBe("https://sepolia.alchemy.test/v2/key");
    expect(getChainMetadata(ANVIL_CHAIN_ID).rpcUrl).toBe("http://127.0.0.1:9545");

    const config = createVelesWagmiConfig();
    expect(config.getClient({ chainId: SEPOLIA_CHAIN_ID }).transport.url).toBe("https://sepolia.alchemy.test/v2/key");
    expect(config.getClient({ chainId: ANVIL_CHAIN_ID }).transport.url).toBe("http://127.0.0.1:9545");
  });

  it("falls back to NEXT_PUBLIC_RPC_URL for Sepolia when NEXT_PUBLIC_CHAIN_ID is 11155111", () => {
    vi.stubEnv("NEXT_PUBLIC_SEPOLIA_RPC_URL", "");
    vi.stubEnv("NEXT_PUBLIC_CHAIN_ID", String(SEPOLIA_CHAIN_ID));
    vi.stubEnv("NEXT_PUBLIC_RPC_URL", "https://sepolia.infura.test/v3/project");

    expect(getChainMetadata(SEPOLIA_CHAIN_ID).rpcUrl).toBe("https://sepolia.infura.test/v3/project");
    expect(getChainMetadata(ANVIL_CHAIN_ID).rpcUrl).toBe("http://127.0.0.1:8545");

    const config = createVelesWagmiConfig();
    expect(config.getClient({ chainId: SEPOLIA_CHAIN_ID }).transport.url).toBe("https://sepolia.infura.test/v3/project");
    expect(config.getClient({ chainId: ANVIL_CHAIN_ID }).transport.url).toBe("http://127.0.0.1:8545");
  });
});

describe("WalletStatusBar view state derivation", () => {
  const rawAddress = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";
  const checksummedAddress = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

  it("derives disconnected state when wallet is not connected", () => {
    const state = deriveWalletViewState({
      address: undefined,
      isConnected: false,
      chainId: undefined,
    });

    expect(state).toEqual({
      status: "disconnected",
      checksummedAddress: null,
      shortAddress: "",
      chainId: null,
      chainName: "Not Connected",
      networkBadgeLabel: "Not Connected",
      isSupportedNetwork: false,
      targetSwitchChainId: 31337,
      targetSwitchLabel: "Switch to Anvil",
    });
  });

  it("derives connected-supported state for Anvil (31337) and Sepolia (11155111)", () => {
    const anvilState = deriveWalletViewState({
      address: rawAddress,
      isConnected: true,
      chainId: 31337,
    });

    expect(anvilState).toEqual({
      status: "connected-supported",
      checksummedAddress,
      shortAddress: "0x7099...79C8",
      chainId: 31337,
      chainName: "Anvil Local",
      networkBadgeLabel: "Anvil Local · 31337",
      isSupportedNetwork: true,
      targetSwitchChainId: 11155111,
      targetSwitchLabel: "Switch to Sepolia",
    });

    const sepoliaState = deriveWalletViewState({
      address: rawAddress,
      isConnected: true,
      chainId: 11155111,
    });

    expect(sepoliaState).toEqual({
      status: "connected-supported",
      checksummedAddress,
      shortAddress: "0x7099...79C8",
      chainId: 11155111,
      chainName: "Sepolia Testnet",
      networkBadgeLabel: "Sepolia Testnet · 11155111",
      isSupportedNetwork: true,
      targetSwitchChainId: 31337,
      targetSwitchLabel: "Switch to Anvil",
    });
  });

  it("derives connected-unsupported state when connected to an unsupported network", () => {
    const unsupportedState = deriveWalletViewState({
      address: rawAddress,
      isConnected: true,
      chainId: 1,
    });

    expect(unsupportedState).toEqual({
      status: "connected-unsupported",
      checksummedAddress,
      shortAddress: "0x7099...79C8",
      chainId: 1,
      chainName: "Unsupported Network",
      networkBadgeLabel: "Unsupported Network",
      isSupportedNetwork: false,
      targetSwitchChainId: 31337,
      targetSwitchLabel: "Switch to Anvil",
    });
  });
});

describe("PostgreSQL database connection sanity check", () => {
  it("queries Session count from local PostgreSQL via Prisma", async () => {
    const sessionCount = await prisma.session.count();
    expect(typeof sessionCount).toBe("number");
    expect(sessionCount).toBeGreaterThanOrEqual(0);
  });
});
