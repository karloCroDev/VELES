import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as snarkjs from "snarkjs";
import {
  OWNERSHIP_ARTIFACT_PATHS,
  hashAssetIdentifier,
  proveOwnership,
} from "@/lib/ownership-credential";
import { getRegistryPublicKey, signOwnershipCredential } from "@/server/registry-eddsa";

const REGISTRY_KEY = "0x" + "11".repeat(32);
const OTHER_KEY = "0x" + "22".repeat(32);
const OWNER = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const STRANGER = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" as const;
const NOW = 1_800_000_000;
const ONE_YEAR = 365 * 24 * 3600;

const artifacts = {
  wasm: path.resolve("public", OWNERSHIP_ARTIFACT_PATHS.wasm.slice(1)),
  zkey: path.resolve("public", OWNERSHIP_ARTIFACT_PATHS.zkey.slice(1)),
};
const vkey = JSON.parse(
  readFileSync(path.resolve("public", OWNERSHIP_ARTIFACT_PATHS.vkey.slice(1)), "utf8")
);

async function issue(overrides: Partial<{ clientAddress: `0x${string}`; category: number; expiry: number; vin: string; key: string }> = {}) {
  return signOwnershipCredential(
    {
      clientAddress: overrides.clientAddress ?? OWNER,
      category: overrides.category ?? 0,
      vinHash: await hashAssetIdentifier(overrides.vin ?? "WVWZZZ1JZXW000001"),
      expiry: overrides.expiry ?? NOW + ONE_YEAR,
    },
    overrides.key ?? REGISTRY_KEY
  );
}

describe("ownershipCredential circuit (Groth16)", () => {
  it("proves a valid Registry Credential bound to the owner wallet and category", async () => {
    const credential = await issue();
    const result = await proveOwnership(credential, OWNER, NOW, artifacts);

    expect(await snarkjs.groth16.verify(vkey, result.publicSignals, result.proof)).toBe(true);
    const registry = await getRegistryPublicKey(REGISTRY_KEY);
    // Public signal order is the contract ABI: [vehicleCommitment, Ax, Ay, category, now, wallet]
    expect(result.publicSignals).toEqual([
      result.vehicleCommitment,
      registry.ax,
      registry.ay,
      "0",
      String(NOW),
      BigInt(OWNER).toString(),
    ]);
  });

  it("produces a stable vehicleCommitment per vehicle across re-issued Credentials", async () => {
    const first = await proveOwnership(await issue(), OWNER, NOW, artifacts);
    const reissued = await proveOwnership(
      await issue({ clientAddress: STRANGER, expiry: NOW + 2 * ONE_YEAR }),
      STRANGER,
      NOW,
      artifacts
    );
    const otherVehicle = await proveOwnership(await issue({ vin: "ZG 1234-AB" }), OWNER, NOW, artifacts);

    expect(reissued.vehicleCommitment).toBe(first.vehicleCommitment);
    expect(otherVehicle.vehicleCommitment).not.toBe(first.vehicleCommitment);
  });

  it("rejects an expired Credential", async () => {
    const credential = await issue({ expiry: NOW });
    await expect(proveOwnership(credential, OWNER, NOW, artifacts)).rejects.toThrow();
  });

  it("rejects a Credential signed by a key other than the Registry key", async () => {
    const forged = await issue({ key: OTHER_KEY });
    const registry = await getRegistryPublicKey(REGISTRY_KEY);
    const claimed = { ...forged, registryKey: registry };
    await expect(proveOwnership(claimed, OWNER, NOW, artifacts)).rejects.toThrow();
  });

  it("rejects a category other than the signed one", async () => {
    const credential = await issue({ category: 0 });
    await expect(proveOwnership({ ...credential, category: 7 }, OWNER, NOW, artifacts)).rejects.toThrow();
  });

  it("rejects a wallet other than the Credential owner", async () => {
    const credential = await issue();
    await expect(proveOwnership(credential, STRANGER, NOW, artifacts)).rejects.toThrow();
  });

  it("does not verify when a public signal (wallet) is swapped after proving", async () => {
    const result = await proveOwnership(await issue(), OWNER, NOW, artifacts);
    const tampered = [...result.publicSignals];
    tampered[5] = BigInt(STRANGER).toString();
    expect(await snarkjs.groth16.verify(vkey, tampered, result.proof)).toBe(false);
  });
});
