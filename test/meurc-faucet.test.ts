import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createPublicClient,
  createWalletClient,
  http,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import {
  DEFAULT_ANVIL_MOCK_EURC_ADDRESS,
  MEURC_DECIMALS,
  MEURC_FAUCET_AMOUNT,
  MEURC_NAME,
  MEURC_SYMBOL,
  claimOnChainMeurcFaucet,
  formatMeurcAmount,
  formatMeurcDisplay,
  getConfiguredMockEurcAddress,
  mockEurcAbi,
  parseMeurcAmount,
  readOnChainMeurcBalance,
} from "@/lib/meurc";
import { canClaimMeurcFaucet } from "@/components/meurc-faucet-card";

// Standard Anvil test private keys (accounts #0 and #1)
const ANVIL_DEPLOYER_PRIVATE_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as const;
const ANVIL_CLIENT_PRIVATE_KEY =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;

function resolveFoundryBinary(binaryName: "anvil" | "forge"): string {
  const homeFoundryPath = path.join(
    process.env.HOME ?? "/home/karlo",
    ".foundry",
    "bin",
    binaryName
  );
  if (existsSync(homeFoundryPath)) {
    return homeFoundryPath;
  }
  return binaryName;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Unable to allocate free TCP port for Anvil"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function loadMockEurcBytecode(): Hex {
  const artifactPath = path.resolve(
    process.cwd(),
    "contracts/out/MockEURC.sol/MockEURC.json"
  );
  if (!existsSync(artifactPath)) {
    const forgeBin = resolveFoundryBinary("forge");
    const buildResult = spawnSync(forgeBin, ["build", "--root", "contracts"], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    if (buildResult.status !== 0) {
      throw new Error(
        `Failed to compile MockEURC.sol via forge build: ${buildResult.stderr}`
      );
    }
  }

  const rawArtifact = JSON.parse(readFileSync(artifactPath, "utf8")) as {
    bytecode?: { object?: string };
  };
  const bytecodeObject = rawArtifact.bytecode?.object;
  if (!bytecodeObject) {
    throw new Error("MockEURC artifact is missing bytecode.object");
  }
  return (bytecodeObject.startsWith("0x")
    ? bytecodeObject
    : `0x${bytecodeObject}`) as Hex;
}

describe("mEURC 6-decimal formatting, parsing, and ABI constants", () => {
  it("exposes canonical 6-decimal mEURC metadata and 1,000 mEURC faucet amount", () => {
    expect(MEURC_NAME).toBe("Mock EURC");
    expect(MEURC_SYMBOL).toBe("mEURC");
    expect(MEURC_DECIMALS).toBe(6);
    expect(MEURC_FAUCET_AMOUNT).toBe(1_000_000_000n);
    expect(DEFAULT_ANVIL_MOCK_EURC_ADDRESS).toBe(
      "0x5FbDB2315678afecb367f032d93F642f64180aa3"
    );
    expect(getConfiguredMockEurcAddress(31337)).toMatch(/^0x[a-fA-F0-9]{40}$/);
    expect(getConfiguredMockEurcAddress(1)).toBeNull();
  });

  it("never falls back to the Anvil address on Sepolia", () => {
    vi.stubEnv("NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA", "");
    expect(getConfiguredMockEurcAddress(11155111)).toBeNull();

    vi.stubEnv(
      "NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA",
      "0x1111111111111111111111111111111111111111"
    );
    expect(getConfiguredMockEurcAddress(11155111)).toBe(
      "0x1111111111111111111111111111111111111111"
    );
    expect(getConfiguredMockEurcAddress(31337)).toBe(DEFAULT_ANVIL_MOCK_EURC_ADDRESS);

    vi.stubEnv("NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA", "not-an-address");
    expect(getConfiguredMockEurcAddress(11155111)).toBeNull();
    vi.unstubAllEnvs();
  });

  it("formats and parses 6-decimal mEURC base units accurately", () => {
    expect(formatMeurcAmount(0n)).toBe("0.00");
    expect(formatMeurcDisplay(0n)).toBe("0.00 mEURC");
    expect(formatMeurcAmount(1_000_000_000n)).toBe("1,000.00");
    expect(formatMeurcDisplay(1_000_000_000n)).toBe("1,000.00 mEURC");
    expect(formatMeurcAmount(1_234_567_890n, 6)).toBe("1,234.567890");

    expect(parseMeurcAmount("1000")).toBe(1_000_000_000n);
    expect(parseMeurcAmount("1,000.00")).toBe(1_000_000_000n);
    expect(parseMeurcAmount("250.5")).toBe(250_500_000n);
  });

  it("includes faucet(), balanceOf(), decimals(), and FaucetClaimed in mockEurcAbi", () => {
    const entryNames = mockEurcAbi.map((item) => ("name" in item ? item.name : ""));
    expect(entryNames).toContain("faucet");
    expect(entryNames).toContain("balanceOf");
    expect(entryNames).toContain("decimals");
    expect(entryNames).toContain("FAUCET_AMOUNT");
    expect(entryNames).toContain("FaucetClaimed");
  });

  it("gates Faucet claims behind both supported network (Anvil/Sepolia) and matching SIWE session", () => {
    const walletAddr = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

    expect(
      canClaimMeurcFaucet({
        isConnected: false,
        connectedAddress: null,
        chainId: 31337,
        isSiweAuthenticated: false,
        authenticatedAddress: null,
      })
    ).toEqual({ allowed: false, reason: "wallet_disconnected" });

    expect(
      canClaimMeurcFaucet({
        isConnected: true,
        connectedAddress: walletAddr,
        chainId: 1,
        isSiweAuthenticated: true,
        authenticatedAddress: walletAddr,
      })
    ).toEqual({ allowed: false, reason: "unsupported_chain" });

    expect(
      canClaimMeurcFaucet({
        isConnected: true,
        connectedAddress: walletAddr,
        chainId: 31337,
        isSiweAuthenticated: false,
        authenticatedAddress: null,
      })
    ).toEqual({ allowed: false, reason: "siwe_required" });

    expect(
      canClaimMeurcFaucet({
        isConnected: true,
        connectedAddress: walletAddr,
        chainId: 31337,
        isSiweAuthenticated: true,
        authenticatedAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      })
    ).toEqual({ allowed: false, reason: "address_mismatch" });

    expect(
      canClaimMeurcFaucet({
        isConnected: true,
        connectedAddress: walletAddr,
        chainId: 31337,
        isSiweAuthenticated: true,
        authenticatedAddress: walletAddr.toLowerCase(),
      })
    ).toEqual({ allowed: true, reason: "ready" });

    expect(
      canClaimMeurcFaucet({
        isConnected: true,
        connectedAddress: walletAddr,
        chainId: 11155111,
        isSiweAuthenticated: true,
        authenticatedAddress: walletAddr,
        hasContractAddress: false,
      })
    ).toEqual({ allowed: false, reason: "contract_not_configured" });
  });
});

describe("claimOnChainMeurcFaucet receipt handling", () => {
  it("throws instead of reporting success when the faucet transaction reverts", async () => {
    const txHash = `0x${"ab".repeat(32)}` as const;
    const readContract = vi.fn();
    const walletClient = {
      chain: foundry,
      writeContract: vi.fn().mockResolvedValue(txHash),
    } as unknown as WalletClient;
    const publicClient = {
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: "reverted" }),
      readContract,
    } as unknown as PublicClient;

    await expect(
      claimOnChainMeurcFaucet({
        walletClient,
        publicClient,
        meurcAddress: DEFAULT_ANVIL_MOCK_EURC_ADDRESS,
        account: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
      })
    ).rejects.toThrow(/reverted/);
    expect(readContract).not.toHaveBeenCalled();
  });
});

describe("MockEURC on-chain Faucet integration against ephemeral local Anvil", () => {
  let anvilProcess: ChildProcessWithoutNullStreams | null = null;
  let publicClient: PublicClient;
  let deployerWalletClient: WalletClient;
  let clientWalletClient: WalletClient;
  let meurcAddress: `0x${string}`;
  const deployerAccount = privateKeyToAccount(ANVIL_DEPLOYER_PRIVATE_KEY);
  const clientAccount = privateKeyToAccount(ANVIL_CLIENT_PRIVATE_KEY);

  beforeAll(async () => {
    const port = await getFreePort();
    const rpcUrl = `http://127.0.0.1:${port}`;
    const anvilBin = resolveFoundryBinary("anvil");

    anvilProcess = spawn(
      anvilBin,
      ["--port", String(port), "--host", "127.0.0.1", "--chain-id", "31337", "--silent"],
      { stdio: "pipe" }
    );
    const spawnFailure = new Promise<never>((_, reject) => {
      anvilProcess?.once("error", (err) => {
        reject(
          new Error(
            `Could not start anvil (${err.message}). Install Foundry: https://getfoundry.sh`
          )
        );
      });
    });
    spawnFailure.catch(() => undefined);

    const chain = {
      ...foundry,
      rpcUrls: {
        default: { http: [rpcUrl] },
        public: { http: [rpcUrl] },
      },
    };

    publicClient = createPublicClient({
      chain,
      transport: http(rpcUrl),
    });

    deployerWalletClient = createWalletClient({
      account: deployerAccount,
      chain,
      transport: http(rpcUrl),
    });

    clientWalletClient = createWalletClient({
      account: clientAccount,
      chain,
      transport: http(rpcUrl),
    });

    // Wait for Anvil RPC readiness (fails fast if the binary could not be spawned)
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        await Promise.race([publicClient.getChainId(), spawnFailure]);
        ready = true;
        break;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith("Could not start anvil")) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    if (!ready) {
      throw new Error("Timed out waiting for ephemeral Anvil node to start");
    }

    const bytecode = loadMockEurcBytecode();
    const deployTxHash = await deployerWalletClient.deployContract({
      abi: mockEurcAbi,
      account: deployerAccount,
      bytecode,
      chain,
    });

    const deployReceipt = await publicClient.waitForTransactionReceipt({
      hash: deployTxHash,
    });
    if (!deployReceipt.contractAddress) {
      throw new Error("MockEURC deployment receipt did not return a contractAddress");
    }
    meurcAddress = deployReceipt.contractAddress;
  });

  afterAll(() => {
    if (anvilProcess && !anvilProcess.killed) {
      anvilProcess.kill("SIGTERM");
    }
  });

  it("deploys MockEURC with 6 decimals, symbol mEURC, and 1,000 mEURC faucet amount", async () => {
    const [name, symbol, decimals, faucetAmount] = await Promise.all([
      publicClient.readContract({
        address: meurcAddress,
        abi: mockEurcAbi,
        functionName: "name",
      }),
      publicClient.readContract({
        address: meurcAddress,
        abi: mockEurcAbi,
        functionName: "symbol",
      }),
      publicClient.readContract({
        address: meurcAddress,
        abi: mockEurcAbi,
        functionName: "decimals",
      }),
      publicClient.readContract({
        address: meurcAddress,
        abi: mockEurcAbi,
        functionName: "FAUCET_AMOUNT",
      }),
    ]);

    expect(name).toBe("Mock EURC");
    expect(symbol).toBe("mEURC");
    expect(decimals).toBe(6);
    expect(faucetAmount).toBe(1_000_000_000n);
  });

  it("mints 1,000.00 mEURC per faucet claim without cooldown and reads updated on-chain balance", async () => {
    const initialBalance = await readOnChainMeurcBalance({
      publicClient,
      meurcAddress,
      account: clientAccount.address,
    });
    expect(initialBalance).toBe(0n);
    expect(formatMeurcDisplay(initialBalance)).toBe("0.00 mEURC");

    // First faucet claim: 0 -> 1,000.00 mEURC
    const firstClaim = await claimOnChainMeurcFaucet({
      walletClient: clientWalletClient,
      publicClient,
      meurcAddress,
      account: clientAccount,
    });

    expect(firstClaim.receipt.status).toBe("success");
    expect(firstClaim.newBalance).toBe(1_000_000_000n);
    expect(formatMeurcDisplay(firstClaim.newBalance)).toBe("1,000.00 mEURC");

    // Second immediate faucet claim (no cooldown): 1,000.00 -> 2,000.00 mEURC
    const secondClaim = await claimOnChainMeurcFaucet({
      walletClient: clientWalletClient,
      publicClient,
      meurcAddress,
      account: clientAccount,
    });

    expect(secondClaim.receipt.status).toBe("success");
    expect(secondClaim.newBalance).toBe(2_000_000_000n);
    expect(formatMeurcDisplay(secondClaim.newBalance)).toBe("2,000.00 mEURC");
  });
});
