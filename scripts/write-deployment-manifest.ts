#!/usr/bin/env node
/**
 * Converts a Foundry broadcast JSON (`run-latest.json`) into a normalized VELES
 * deployment manifest (`deployments/<network>.json`) and prints the `.env` block.
 *
 * Usage:
 *   node scripts/write-deployment-manifest.ts <broadcastJsonPath> <outputJsonPath> <chainId> <network>
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { formatDeploymentEnvBlock, parseFoundryBroadcast } from "../src/lib/deployments.ts";

async function main(): Promise<void> {
  const [broadcastPathArg, outputPathArg, chainIdArg, networkArg] = process.argv.slice(2);
  if (!broadcastPathArg || !outputPathArg || !chainIdArg || !networkArg) {
    throw new Error(
      "Usage: node scripts/write-deployment-manifest.ts <broadcastJsonPath> <outputJsonPath> <chainId> <network>"
    );
  }

  const chainId = Number.parseInt(chainIdArg, 10);
  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error(`Invalid chainId: ${chainIdArg}`);
  }

  const broadcastPath = resolve(process.cwd(), broadcastPathArg);
  const outputPath = resolve(process.cwd(), outputPathArg);
  const raw = JSON.parse(await readFile(broadcastPath, "utf8")) as unknown;
  const manifest = parseFoundryBroadcast(raw, { chainId, network: networkArg });

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(`Deployment manifest written to ${outputPathArg}`);
  console.log("");
  console.log(formatDeploymentEnvBlock(manifest));

  if (chainId === 11_155_111) {
    console.log("");
    console.log("# Sepolia Etherscan links");
    console.log(`# MockEURC:                    https://sepolia.etherscan.io/address/${manifest.contracts.mockEurc}`);
    console.log(
      `# OwnershipCredentialVerifier: https://sepolia.etherscan.io/address/${manifest.contracts.ownershipCredentialVerifier}`
    );
    console.log(
      `# AssessorCredentialVerifier:  https://sepolia.etherscan.io/address/${manifest.contracts.assessorCredentialVerifier}`
    );
    console.log(
      `# AssessorRegistry:            https://sepolia.etherscan.io/address/${manifest.contracts.assessorRegistry}`
    );
    console.log(`# JobMarket:                   https://sepolia.etherscan.io/address/${manifest.contracts.jobMarket}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
