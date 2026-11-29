import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { getAddress } from "viem";
import { afterEach, describe, expect, it } from "vitest";
import {
  formatDeploymentEnvBlock,
  parseDeploymentManifest,
  parseFoundryBroadcast,
  resolveDeploymentAddresses,
  type DeploymentManifest,
} from "@/lib/deployments";
import { loadDeploymentManifest } from "@/server/deployments";

const SAMPLE_ADDRESSES = {
  mockEurc: "0x1111111111111111111111111111111111111111",
  ownershipCredentialVerifier: "0x2222222222222222222222222222222222222222",
  assessorCredentialVerifier: "0x3333333333333333333333333333333333333333",
  assessorRegistry: "0x4444444444444444444444444444444444444444",
  jobMarket: "0x5555555555555555555555555555555555555555",
  deployer: "0x6666666666666666666666666666666666666666",
} as const;

const SAMPLE_MANIFEST: DeploymentManifest = {
  chainId: 11155111,
  network: "sepolia",
  deployedAt: "2026-11-29T12:00:00.000Z",
  deployBlock: 7_234_567,
  deployer: getAddress(SAMPLE_ADDRESSES.deployer),
  contracts: {
    mockEurc: getAddress(SAMPLE_ADDRESSES.mockEurc),
    ownershipCredentialVerifier: getAddress(SAMPLE_ADDRESSES.ownershipCredentialVerifier),
    assessorCredentialVerifier: getAddress(SAMPLE_ADDRESSES.assessorCredentialVerifier),
    assessorRegistry: getAddress(SAMPLE_ADDRESSES.assessorRegistry),
    jobMarket: getAddress(SAMPLE_ADDRESSES.jobMarket),
  },
};

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Deployment manifest schema, parser, and loader", () => {
  it("parses and checksums a valid deployment manifest", () => {
    const parsed = parseDeploymentManifest({
      ...SAMPLE_MANIFEST,
      deployer: "0xaabbccddeeff00112233445566778899aabbccdd",
      contracts: {
        ...SAMPLE_MANIFEST.contracts,
        jobMarket: "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      },
    });

    expect(parsed.chainId).toBe(11155111);
    expect(parsed.deployBlock).toBe(7_234_567);
    expect(parsed.deployer).toBe(getAddress("0xaabbccddeeff00112233445566778899aabbccdd"));
    expect(parsed.contracts.jobMarket).toBe(getAddress("0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef"));
  });

  it("rejects malformed manifests with invalid addresses or negative deployBlock", () => {
    expect(() =>
      parseDeploymentManifest({
        ...SAMPLE_MANIFEST,
        contracts: { ...SAMPLE_MANIFEST.contracts, jobMarket: "not-an-address" },
      })
    ).toThrow();

    expect(() =>
      parseDeploymentManifest({
        ...SAMPLE_MANIFEST,
        deployBlock: -1,
      })
    ).toThrow();
  });

  it("extracts all 5 contracts and JobMarket deployBlock from Foundry broadcast JSON", () => {
    const broadcast = {
      timestamp: 1_764_417_600,
      transactions: [
        {
          hash: "0xaaa1",
          transactionType: "CREATE",
          contractName: "MockEURC",
          contractAddress: SAMPLE_ADDRESSES.mockEurc,
          transaction: { from: SAMPLE_ADDRESSES.deployer },
        },
        {
          hash: "0xaaa2",
          transactionType: "CREATE",
          contractName: "OwnershipCredentialVerifier",
          contractAddress: SAMPLE_ADDRESSES.ownershipCredentialVerifier,
          transaction: { from: SAMPLE_ADDRESSES.deployer },
        },
        {
          hash: "0xaaa3",
          transactionType: "CREATE",
          contractName: "AssessorCredentialVerifier",
          contractAddress: SAMPLE_ADDRESSES.assessorCredentialVerifier,
          transaction: { from: SAMPLE_ADDRESSES.deployer },
        },
        {
          hash: "0xaaa4",
          transactionType: "CREATE",
          contractName: "AssessorRegistry",
          contractAddress: SAMPLE_ADDRESSES.assessorRegistry,
          transaction: { from: SAMPLE_ADDRESSES.deployer },
        },
        {
          hash: "0xaaa5",
          transactionType: "CREATE",
          contractName: "JobMarket",
          contractAddress: SAMPLE_ADDRESSES.jobMarket,
          transaction: { from: SAMPLE_ADDRESSES.deployer },
        },
        {
          hash: "0xaaa6",
          transactionType: "CALL",
          contractName: "JobMarket",
          contractAddress: SAMPLE_ADDRESSES.jobMarket,
          function: "grantRole(bytes32,address)",
        },
      ],
      receipts: [
        { transactionHash: "0xaaa1", blockNumber: "0x6e6405" },
        { transactionHash: "0xaaa5", blockNumber: "0x6e6407" },
      ],
    };

    const manifest = parseFoundryBroadcast(broadcast, {
      chainId: 11155111,
      network: "sepolia",
      deployedAt: "2026-11-29T12:00:00.000Z",
    });

    expect(manifest).toEqual(SAMPLE_MANIFEST);
  });

  it("throws when Foundry broadcast JSON is missing a required contract", () => {
    expect(() =>
      parseFoundryBroadcast(
        {
          transactions: [
            {
              hash: "0xaaa1",
              transactionType: "CREATE",
              contractName: "MockEURC",
              contractAddress: SAMPLE_ADDRESSES.mockEurc,
            },
          ],
          receipts: [{ transactionHash: "0xaaa1", blockNumber: "0x10" }],
        },
        { chainId: 11155111, network: "sepolia" }
      )
    ).toThrow(/JobMarket|AssessorRegistry|Verifier/);
  });

  it("formats .env blocks with chain-specific NEXT_PUBLIC_MOCK_EURC_ADDRESS", () => {
    const sepoliaEnv = formatDeploymentEnvBlock(SAMPLE_MANIFEST);
    expect(sepoliaEnv).toContain("CHAIN_ID=11155111");
    expect(sepoliaEnv).toContain(`JOB_MARKET_ADDRESS=${SAMPLE_MANIFEST.contracts.jobMarket}`);
    expect(sepoliaEnv).toContain("JOB_MARKET_DEPLOY_BLOCK=7234567");
    expect(sepoliaEnv).toContain(`NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA=${SAMPLE_MANIFEST.contracts.mockEurc}`);
    expect(sepoliaEnv).not.toContain("NEXT_PUBLIC_MOCK_EURC_ADDRESS_ANVIL=");

    const anvilEnv = formatDeploymentEnvBlock({ ...SAMPLE_MANIFEST, chainId: 31337, network: "anvil" });
    expect(anvilEnv).toContain("CHAIN_ID=31337");
    expect(anvilEnv).toContain(`NEXT_PUBLIC_MOCK_EURC_ADDRESS_ANVIL=${SAMPLE_MANIFEST.contracts.mockEurc}`);
    expect(anvilEnv).not.toContain("NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA=");
  });

  it("resolves addresses with explicit env vars taking precedence over manifest", () => {
    const overrideJobMarket = getAddress("0x9999999999999999999999999999999999999999");
    const resolved = resolveDeploymentAddresses(
      {
        JOB_MARKET_ADDRESS: overrideJobMarket.toLowerCase(),
        JOB_MARKET_DEPLOY_BLOCK: "8000000",
        ASSESSOR_REGISTRY_ADDRESS: "",
      },
      SAMPLE_MANIFEST
    );

    expect(resolved.jobMarket).toBe(overrideJobMarket);
    expect(resolved.deployBlock).toBe(8_000_000n);
    expect(resolved.assessorRegistry).toBe(SAMPLE_MANIFEST.contracts.assessorRegistry);
    expect(resolved.mockEurc).toBe(SAMPLE_MANIFEST.contracts.mockEurc);
  });

  it("loads a manifest from deployments/<network>.json and returns null when missing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "veles-deployments-"));
    tempDirs.push(dir);

    expect(await loadDeploymentManifest("sepolia", dir)).toBeNull();

    mkdirSync(join(dir, "deployments"), { recursive: true });
    writeFileSync(join(dir, "deployments", "sepolia.json"), JSON.stringify(SAMPLE_MANIFEST, null, 2));

    expect(await loadDeploymentManifest("sepolia", dir)).toEqual(SAMPLE_MANIFEST);
  });

  it("CLI writes deployments/sepolia.json from Foundry broadcast JSON and prints .env lines", () => {
    const dir = mkdtempSync(join(tmpdir(), "veles-broadcast-cli-"));
    tempDirs.push(dir);
    const broadcastPath = join(dir, "run-latest.json");
    const outputPath = join(dir, "deployments", "sepolia.json");

    writeFileSync(
      broadcastPath,
      JSON.stringify({
        timestamp: 1_764_417_600,
        transactions: [
          { hash: "0x1", transactionType: "CREATE", contractName: "MockEURC", contractAddress: SAMPLE_ADDRESSES.mockEurc },
          {
            hash: "0x2",
            transactionType: "CREATE",
            contractName: "OwnershipCredentialVerifier",
            contractAddress: SAMPLE_ADDRESSES.ownershipCredentialVerifier,
          },
          {
            hash: "0x3",
            transactionType: "CREATE",
            contractName: "AssessorCredentialVerifier",
            contractAddress: SAMPLE_ADDRESSES.assessorCredentialVerifier,
          },
          {
            hash: "0x4",
            transactionType: "CREATE",
            contractName: "AssessorRegistry",
            contractAddress: SAMPLE_ADDRESSES.assessorRegistry,
          },
          {
            hash: "0x5",
            transactionType: "CREATE",
            contractName: "JobMarket",
            contractAddress: SAMPLE_ADDRESSES.jobMarket,
            transaction: { from: SAMPLE_ADDRESSES.deployer },
          },
        ],
        receipts: [{ transactionHash: "0x5", blockNumber: "0x6e6407" }],
      })
    );

    const scriptPath = resolve(process.cwd(), "scripts/write-deployment-manifest.ts");
    const stdout = execFileSync(
      process.execPath,
      [scriptPath, broadcastPath, outputPath, "11155111", "sepolia"],
      { encoding: "utf8" }
    );

    expect(stdout).toContain(`JOB_MARKET_ADDRESS=${SAMPLE_MANIFEST.contracts.jobMarket}`);
    expect(stdout).toContain("JOB_MARKET_DEPLOY_BLOCK=7234567");
    expect(stdout).toContain(`NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA=${SAMPLE_MANIFEST.contracts.mockEurc}`);
    expect(stdout).toContain(`https://sepolia.etherscan.io/address/${SAMPLE_MANIFEST.contracts.jobMarket}`);

    const written = parseDeploymentManifest(JSON.parse(readFileSync(outputPath, "utf8")));
    expect(written.contracts).toEqual(SAMPLE_MANIFEST.contracts);
    expect(written.deployBlock).toBe(7_234_567);
    expect(written.chainId).toBe(11155111);
  });
});
