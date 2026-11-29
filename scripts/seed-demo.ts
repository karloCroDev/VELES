#!/usr/bin/env node
/**
 * Idempotent demo seed CLI for the VELES 5-minute jury presentation.
 *
 * Seeds 6 Assessors (Zagreb, Split, Rijeka) and 2 Clients (Zagreb car + Split yacht)
 * into PostgreSQL, optionally registers Assessors on-chain via real Groth16 proofs,
 * tops up Client mEURC balances, and writes JSON credential backups.
 *
 * Usage:
 *   pnpm demo:seed                 Seed DB + on-chain (if contract addresses are configured)
 *   pnpm demo:seed --db-only       Seed PostgreSQL + JSON credential backups only
 *   pnpm demo:seed --out <dir>     Write JSON credential backups to <dir> (default: .demo-credentials)
 *   pnpm demo:seed --no-backups    Skip writing JSON credential backup files
 */
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT_DIR, "src");

function resolveTsFile(basePath: string): string | null {
  for (const candidate of [basePath, `${basePath}.ts`, `${basePath}.tsx`, path.join(basePath, "index.ts")]) {
    if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return pathToFileURL(candidate).href;
  }
  return null;
}

// Allow `node scripts/seed-demo.ts` to import `@/*` modules from `src/` without external runners.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const resolved = resolveTsFile(path.join(SRC_DIR, specifier.slice(2)));
      if (resolved) return { url: resolved, shortCircuit: true };
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveTsFile(path.resolve(parentDir, specifier));
      if (resolved) return { url: resolved, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

function printHelp(): void {
  console.log(`Usage: pnpm demo:seed [options]

Options:
  --db-only       Seed PostgreSQL only (skip on-chain Assessor registration & mEURC minting)
  --out <dir>     Output directory for JSON credential backups (default: .demo-credentials)
  --no-backups    Do not write JSON credential backup files
  -h, --help      Show this help message`);
}

function parseArgs(argv: string[]) {
  let dbOnly = false;
  let backupDir: string | undefined = path.join(ROOT_DIR, ".demo-credentials");
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "--db-only") {
      dbOnly = true;
    } else if (arg === "--no-backups") {
      backupDir = undefined;
    } else if (arg === "--out") {
      const next = argv[i + 1];
      if (!next) throw new Error("Missing directory argument after --out");
      backupDir = path.resolve(process.cwd(), next);
      i += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { dbOnly, backupDir, help };
}

async function main(): Promise<void> {
  const { dbOnly, backupDir, help } = parseArgs(process.argv.slice(2));
  if (help) {
    printHelp();
    return;
  }

  const envPath = path.join(ROOT_DIR, ".env");
  if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }

  const [
    { createWalletClient, formatUnits, http, isAddress },
    { privateKeyToAccount },
    { getAssessorRegistryAddress, getPublicClient },
    { DEMO_ASSESSORS, DEMO_CLIENTS, disconnectDemoDb, seedDemoDataset },
  ] = await Promise.all([
    import("viem"),
    import("viem/accounts"),
    import("../src/server/chain.ts"),
    import("../src/server/demo-seed.ts"),
  ]);

  try {
    const assessorAccounts = DEMO_ASSESSORS.map((a) => privateKeyToAccount(a.defaultAnvilPrivateKey));
    const clientAccounts = DEMO_CLIENTS.map((c) => privateKeyToAccount(c.defaultAnvilPrivateKey));

    let onChain: Parameters<typeof seedDemoDataset>[0]["onChain"];
    const registryEnv = process.env.ASSESSOR_REGISTRY_ADDRESS?.trim();
    if (!dbOnly && registryEnv && isAddress(registryEnv)) {
      const publicClient = getPublicClient();
      const assessorRegistryAddress = getAssessorRegistryAddress();
      const mockEurcEnv = process.env.MOCK_EURC_ADDRESS?.trim();
      onChain = {
        publicClient,
        assessorRegistryAddress,
        walletFor: (account) =>
          createWalletClient({
            account,
            chain: publicClient.chain,
            transport: http(publicClient.transport.url),
          }),
        assessorAccounts,
        clientAccounts,
        mockEurcAddress: mockEurcEnv && isAddress(mockEurcEnv) ? (mockEurcEnv as `0x${string}`) : undefined,
      };
    } else if (!dbOnly) {
      console.log("Note: ASSESSOR_REGISTRY_ADDRESS not configured; running DB-only seed.");
    }

    const result = await seedDemoDataset({
      assessorAddresses: assessorAccounts.map((a) => a.address),
      clientAddresses: clientAccounts.map((c) => c.address),
      onChain,
      backupDir,
    });

    console.log("Seeded 6 demo Assessors:");
    for (const a of result.assessors) {
      const status = a.activeOnChain ? "ACTIVE on-chain" : "APPROVED (DB only)";
      console.log(
        `  [${a.profile.city}] ${a.profile.name.padEnd(14)} ${a.walletAddress}  mask=${a.profile.categories}  ${status}`
      );
    }

    console.log("\nSeeded 2 demo Clients:");
    for (const c of result.clients) {
      const bal = c.meurcBalance !== null ? `${formatUnits(c.meurcBalance, 6)} mEURC` : "n/a";
      console.log(
        `  [${c.profile.city}] ${c.profile.label.padEnd(38)} ${c.walletAddress}  cat=${c.profile.category}  bal=${bal}`
      );
    }

    if (backupDir) {
      console.log(`\nJSON credential backups written to: ${path.relative(ROOT_DIR, backupDir) || backupDir}`);
    }
  } finally {
    await disconnectDemoDb();
  }
}

main().then(
  // snarkjs leaves its per-core bn128 worker pool running, which keeps Node alive after proving.
  () => process.exit(0),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
);
