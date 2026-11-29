#!/usr/bin/env node
/**
 * Generates or derives BabyJubJub EdDSA signing keys and public coordinates (Ax, Ay)
 * for VELES Issuer (AssessorRegistry) and Registry (JobMarket).
 *
 * Usage:
 *   pnpm keys:eddsa            Generate fresh Issuer & Registry private + public keys
 *   pnpm keys:eddsa --from-env Derive public Ax/Ay from existing ISSUER_EDDSA_PRIVATE_KEY
 *                              and REGISTRY_EDDSA_PRIVATE_KEY in environment / .env
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  deriveEddsaPublicKey,
  formatEddsaEnvBlock,
  generateEddsaKeyPair,
  normalizeEddsaPrivateKeyHex,
} from "../src/server/eddsa-keys.ts";

function printHelp(): void {
  console.log(`Usage: pnpm keys:eddsa [options]

Options:
  --from-env  Derive ISSUER_PUBLIC_KEY_AX/AY and REGISTRY_PUBLIC_KEY_AX/AY from
              existing private keys in process.env or .env without rotating them.
  -h, --help  Show this help message.`);
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.has("-h")) {
    printHelp();
    return;
  }

  const fromEnv = args.has("--from-env");
  if (fromEnv) {
    const envPath = resolve(process.cwd(), ".env");
    if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(envPath);
    }

    const issuerPrivateKey = normalizeEddsaPrivateKeyHex(
      process.env.ISSUER_EDDSA_PRIVATE_KEY ?? "",
      "ISSUER_EDDSA_PRIVATE_KEY"
    );
    const registryPrivateKey = normalizeEddsaPrivateKeyHex(
      process.env.REGISTRY_EDDSA_PRIVATE_KEY ?? "",
      "REGISTRY_EDDSA_PRIVATE_KEY"
    );

    const [issuerPublicKey, registryPublicKey] = await Promise.all([
      deriveEddsaPublicKey(issuerPrivateKey),
      deriveEddsaPublicKey(registryPrivateKey),
    ]);

    console.log(
      formatEddsaEnvBlock({
        issuer: { privateKey: issuerPrivateKey, publicKey: issuerPublicKey },
        registry: { privateKey: registryPrivateKey, publicKey: registryPublicKey },
      })
    );
    return;
  }

  const [issuer, registry] = await Promise.all([generateEddsaKeyPair(), generateEddsaKeyPair()]);
  console.log(formatEddsaEnvBlock({ issuer, registry }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
