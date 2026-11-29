/**
 * Typed deployment manifest schema, Foundry broadcast JSON parser, `.env` formatter,
 * and manifest loader for `deployments/sepolia.json` and `deployments/anvil.json`.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

const SEPOLIA_CHAIN_ID = 11_155_111;

const checksumAddressSchema = z
  .string()
  .trim()
  .refine((value) => isAddress(value), "Invalid Ethereum address")
  .transform((value) => getAddress(value));

export const deploymentManifestSchema = z.object({
  chainId: z.number().int().positive(),
  network: z.string().min(1),
  deployedAt: z.string().min(1),
  deployBlock: z.number().int().nonnegative(),
  deployer: checksumAddressSchema.optional(),
  contracts: z.object({
    mockEurc: checksumAddressSchema,
    ownershipCredentialVerifier: checksumAddressSchema,
    assessorCredentialVerifier: checksumAddressSchema,
    assessorRegistry: checksumAddressSchema,
    jobMarket: checksumAddressSchema,
  }),
});

export type DeploymentManifest = z.infer<typeof deploymentManifestSchema>;
export type DeploymentNetwork = "sepolia" | "anvil";

/** Validates and normalizes (EIP-55 checksums) a parsed deployment manifest object. */
export function parseDeploymentManifest(raw: unknown): DeploymentManifest {
  return deploymentManifestSchema.parse(raw);
}

interface BroadcastTransaction {
  hash?: unknown;
  transactionType?: unknown;
  contractName?: unknown;
  contractAddress?: unknown;
  transaction?: { from?: unknown };
}

interface BroadcastReceipt {
  transactionHash?: unknown;
  blockNumber?: unknown;
}

const REQUIRED_CONTRACTS = [
  ["MockEURC", "mockEurc"],
  ["OwnershipCredentialVerifier", "ownershipCredentialVerifier"],
  ["AssessorCredentialVerifier", "assessorCredentialVerifier"],
  ["AssessorRegistry", "assessorRegistry"],
  ["JobMarket", "jobMarket"],
] as const;

function parseBlockNumber(raw: unknown): number {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0) {
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
      const value = Number.parseInt(trimmed.slice(2), 16);
      if (Number.isSafeInteger(value) && value >= 0) return value;
    }
    if (/^\d+$/.test(trimmed)) {
      const value = Number.parseInt(trimmed, 10);
      if (Number.isSafeInteger(value) && value >= 0) return value;
    }
  }
  throw new Error(`Invalid blockNumber in Foundry broadcast receipt: ${String(raw)}`);
}

/**
 * Parses a Foundry `broadcast/Deploy.s.sol/<chainId>/run-latest.json` object into a
 * normalized `DeploymentManifest`.
 */
export function parseFoundryBroadcast(
  raw: unknown,
  options: { chainId: number; network: string; deployedAt?: string }
): DeploymentManifest {
  if (!raw || typeof raw !== "object") {
    throw new Error("Foundry broadcast JSON must be an object");
  }
  const record = raw as {
    timestamp?: unknown;
    transactions?: unknown;
    receipts?: unknown;
  };
  if (!Array.isArray(record.transactions)) {
    throw new Error("Foundry broadcast JSON is missing transactions array");
  }

  const creates = new Map<string, BroadcastTransaction>();
  for (const entry of record.transactions as BroadcastTransaction[]) {
    if (
      entry &&
      entry.transactionType === "CREATE" &&
      typeof entry.contractName === "string" &&
      typeof entry.contractAddress === "string"
    ) {
      creates.set(entry.contractName, entry);
    }
  }

  const missing = REQUIRED_CONTRACTS.filter(([solidityName]) => !creates.has(solidityName)).map(
    ([solidityName]) => solidityName
  );
  if (missing.length > 0) {
    throw new Error(`Foundry broadcast JSON is missing deployed contract(s): ${missing.join(", ")}`);
  }

  const receipts = Array.isArray(record.receipts) ? (record.receipts as BroadcastReceipt[]) : [];
  const jobMarketTx = creates.get("JobMarket")!;
  const jobMarketHash = typeof jobMarketTx.hash === "string" ? jobMarketTx.hash.toLowerCase() : null;
  const matchingReceipt =
    (jobMarketHash
      ? receipts.find(
          (r) => typeof r.transactionHash === "string" && r.transactionHash.toLowerCase() === jobMarketHash
        )
      : undefined) ?? receipts[receipts.length - 1];

  const deployBlock = matchingReceipt ? parseBlockNumber(matchingReceipt.blockNumber) : 0;
  const rawDeployer = jobMarketTx.transaction?.from;
  const deployer = typeof rawDeployer === "string" && isAddress(rawDeployer) ? getAddress(rawDeployer) : undefined;

  const deployedAt =
    options.deployedAt ??
    (typeof record.timestamp === "number" && Number.isFinite(record.timestamp)
      ? new Date(record.timestamp * 1000).toISOString()
      : new Date().toISOString());

  return parseDeploymentManifest({
    chainId: options.chainId,
    network: options.network,
    deployedAt,
    deployBlock,
    ...(deployer ? { deployer } : {}),
    contracts: {
      mockEurc: creates.get("MockEURC")!.contractAddress,
      ownershipCredentialVerifier: creates.get("OwnershipCredentialVerifier")!.contractAddress,
      assessorCredentialVerifier: creates.get("AssessorCredentialVerifier")!.contractAddress,
      assessorRegistry: creates.get("AssessorRegistry")!.contractAddress,
      jobMarket: creates.get("JobMarket")!.contractAddress,
    },
  });
}

/** Formats a copy-pasteable `.env` block for the deployed contracts and block height. */
export function formatDeploymentEnvBlock(manifest: DeploymentManifest): string {
  const mockEurcPublicKey =
    manifest.chainId === SEPOLIA_CHAIN_ID
      ? "NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA"
      : "NEXT_PUBLIC_MOCK_EURC_ADDRESS_ANVIL";

  return [
    `# Deployed contracts (${manifest.network}, chainId=${manifest.chainId})`,
    `CHAIN_ID=${manifest.chainId}`,
    `MOCK_EURC_ADDRESS=${manifest.contracts.mockEurc}`,
    `ASSESSOR_REGISTRY_ADDRESS=${manifest.contracts.assessorRegistry}`,
    `JOB_MARKET_ADDRESS=${manifest.contracts.jobMarket}`,
    `JOB_MARKET_DEPLOY_BLOCK=${manifest.deployBlock}`,
    `NEXT_PUBLIC_CHAIN_ID=${manifest.chainId}`,
    `${mockEurcPublicKey}=${manifest.contracts.mockEurc}`,
    `NEXT_PUBLIC_ASSESSOR_REGISTRY_ADDRESS=${manifest.contracts.assessorRegistry}`,
    `NEXT_PUBLIC_JOB_MARKET_ADDRESS=${manifest.contracts.jobMarket}`,
  ].join("\n");
}

function resolveAddress(
  envValue: string | undefined,
  manifestValue: `0x${string}` | undefined
): `0x${string}` | null {
  const trimmed = envValue?.trim();
  if (trimmed && isAddress(trimmed)) {
    return getAddress(trimmed);
  }
  return manifestValue ?? null;
}

function resolveDeployBlock(
  envValue: string | undefined,
  manifestValue: number | undefined
): bigint | null {
  const trimmed = envValue?.trim();
  if (trimmed && /^\d+$/.test(trimmed)) {
    return BigInt(trimmed);
  }
  return manifestValue !== undefined ? BigInt(manifestValue) : null;
}

/**
 * Resolves contract addresses and `deployBlock`, giving strict precedence to explicit env
 * variables and falling back to a loaded deployment manifest when unset.
 */
export function resolveDeploymentAddresses(
  env: Record<string, string | undefined>,
  manifest?: DeploymentManifest | null
): {
  mockEurc: `0x${string}` | null;
  assessorRegistry: `0x${string}` | null;
  jobMarket: `0x${string}` | null;
  deployBlock: bigint | null;
} {
  return {
    mockEurc: resolveAddress(env.MOCK_EURC_ADDRESS, manifest?.contracts.mockEurc),
    assessorRegistry: resolveAddress(env.ASSESSOR_REGISTRY_ADDRESS, manifest?.contracts.assessorRegistry),
    jobMarket: resolveAddress(env.JOB_MARKET_ADDRESS, manifest?.contracts.jobMarket),
    deployBlock: resolveDeployBlock(env.JOB_MARKET_DEPLOY_BLOCK, manifest?.deployBlock),
  };
}

/** Loads `deployments/<network>.json` if present; returns `null` when the file does not exist. */
export async function loadDeploymentManifest(
  network: DeploymentNetwork,
  rootDir = process.cwd()
): Promise<DeploymentManifest | null> {
  const filePath = resolve(rootDir, "deployments", `${network}.json`);
  try {
    const raw = await readFile(filePath, "utf8");
    return parseDeploymentManifest(JSON.parse(raw));
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
