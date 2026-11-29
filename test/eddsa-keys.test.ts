import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deriveEddsaPublicKey,
  formatEddsaEnvBlock,
  generateEddsaKeyPair,
  generateEddsaPrivateKeyHex,
} from "@/server/eddsa-keys";
import { SNARK_SCALAR_FIELD } from "@/lib/zk";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { getRegistryPublicKey } from "@/server/registry-eddsa";

const ISSUER_TEST_KEY = "0x1111111111111111111111111111111111111111111111111111111111111111";
const REGISTRY_TEST_KEY = "2222222222222222222222222222222222222222222222222222222222222222";
const SCRIPT_PATH = resolve(process.cwd(), "scripts/generate-eddsa-keys.ts");

describe("EdDSA BabyJubJub key helpers", () => {
  it("generates distinct 32-byte hex private keys", () => {
    const first = generateEddsaPrivateKeyHex();
    const second = generateEddsaPrivateKeyHex();

    expect(first).toMatch(/^0x[0-9a-f]{64}$/);
    expect(second).toMatch(/^0x[0-9a-f]{64}$/);
    expect(first).not.toBe(second);
  });

  it("derives public keys matching getIssuerPublicKey and getRegistryPublicKey within BN254 scalar field", async () => {
    const issuerPub = await deriveEddsaPublicKey(ISSUER_TEST_KEY);
    const registryPub = await deriveEddsaPublicKey(REGISTRY_TEST_KEY);

    expect(issuerPub).toEqual(await getIssuerPublicKey(ISSUER_TEST_KEY));
    expect(registryPub).toEqual(await getRegistryPublicKey(REGISTRY_TEST_KEY));

    for (const coord of [issuerPub.ax, issuerPub.ay, registryPub.ax, registryPub.ay]) {
      expect(coord).toMatch(/^\d+$/);
      const value = BigInt(coord);
      expect(value).toBeGreaterThan(0n);
      expect(value).toBeLessThan(SNARK_SCALAR_FIELD);
    }
  });

  it("rejects private keys that are not 32 bytes of hex", async () => {
    await expect(deriveEddsaPublicKey("")).rejects.toThrow(/32 bytes of hex/i);
    await expect(deriveEddsaPublicKey("0x1234")).rejects.toThrow(/32 bytes of hex/i);
    await expect(deriveEddsaPublicKey("z".repeat(64))).rejects.toThrow(/32 bytes of hex/i);
  });

  it("generates a valid keypair and formats a ready-to-paste .env block", async () => {
    const issuer = await generateEddsaKeyPair();
    const registry = await generateEddsaKeyPair();

    expect(await deriveEddsaPublicKey(issuer.privateKey)).toEqual(issuer.publicKey);
    expect(await deriveEddsaPublicKey(registry.privateKey)).toEqual(registry.publicKey);

    const envBlock = formatEddsaEnvBlock({ issuer, registry });
    expect(envBlock).toContain(`ISSUER_EDDSA_PRIVATE_KEY=${issuer.privateKey}`);
    expect(envBlock).toContain(`ISSUER_PUBLIC_KEY_AX=${issuer.publicKey.ax}`);
    expect(envBlock).toContain(`ISSUER_PUBLIC_KEY_AY=${issuer.publicKey.ay}`);
    expect(envBlock).toContain(`REGISTRY_EDDSA_PRIVATE_KEY=${registry.privateKey}`);
    expect(envBlock).toContain(`REGISTRY_PUBLIC_KEY_AX=${registry.publicKey.ax}`);
    expect(envBlock).toContain(`REGISTRY_PUBLIC_KEY_AY=${registry.publicKey.ay}`);
  });

  it("CLI derives public keys from env without rotating private keys when --from-env is passed", async () => {
    const expectedIssuer = await getIssuerPublicKey(ISSUER_TEST_KEY);
    const expectedRegistry = await getRegistryPublicKey(REGISTRY_TEST_KEY);

    const stdout = execFileSync(process.execPath, [SCRIPT_PATH, "--from-env"], {
      encoding: "utf8",
      env: {
        ...process.env,
        ISSUER_EDDSA_PRIVATE_KEY: ISSUER_TEST_KEY,
        REGISTRY_EDDSA_PRIVATE_KEY: REGISTRY_TEST_KEY,
      },
    });

    expect(stdout).toContain(`ISSUER_EDDSA_PRIVATE_KEY=${ISSUER_TEST_KEY}`);
    expect(stdout).toContain(`ISSUER_PUBLIC_KEY_AX=${expectedIssuer.ax}`);
    expect(stdout).toContain(`ISSUER_PUBLIC_KEY_AY=${expectedIssuer.ay}`);
    expect(stdout).toContain(`REGISTRY_EDDSA_PRIVATE_KEY=0x${REGISTRY_TEST_KEY}`);
    expect(stdout).toContain(`REGISTRY_PUBLIC_KEY_AX=${expectedRegistry.ax}`);
    expect(stdout).toContain(`REGISTRY_PUBLIC_KEY_AY=${expectedRegistry.ay}`);
  });

  it("CLI generates fresh valid keys by default", async () => {
    const stdout = execFileSync(process.execPath, [SCRIPT_PATH], {
      encoding: "utf8",
    });

    const vars = Object.fromEntries(
      stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const idx = line.indexOf("=");
          return [line.slice(0, idx), line.slice(idx + 1)];
        })
    );

    expect(vars.ISSUER_EDDSA_PRIVATE_KEY).toMatch(/^0x[0-9a-f]{64}$/);
    expect(vars.REGISTRY_EDDSA_PRIVATE_KEY).toMatch(/^0x[0-9a-f]{64}$/);
    expect(await getIssuerPublicKey(vars.ISSUER_EDDSA_PRIVATE_KEY)).toEqual({
      ax: vars.ISSUER_PUBLIC_KEY_AX,
      ay: vars.ISSUER_PUBLIC_KEY_AY,
    });
    expect(await getRegistryPublicKey(vars.REGISTRY_EDDSA_PRIVATE_KEY)).toEqual({
      ax: vars.REGISTRY_PUBLIC_KEY_AX,
      ay: vars.REGISTRY_PUBLIC_KEY_AY,
    });
  });
});
