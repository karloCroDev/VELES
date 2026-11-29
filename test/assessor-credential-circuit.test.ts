import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as snarkjs from "snarkjs";
import {
  ASSESSOR_ARTIFACT_PATHS,
  assessorCommitment,
  encodeAssessorName,
  generateAssessorSecret,
  hashLicence,
  proveAssessorCredential,
  type AssessorCredentialData,
} from "@/lib/assessor-credential";
import { getIssuerPublicKey, signAssessorCredential } from "@/server/issuer-eddsa";

const ISSUER_KEY = "0x" + "33".repeat(32);
const OTHER_KEY = "0x" + "44".repeat(32);
const ASSESSOR = "0x90F79bf6EB2c4f870365E785982E1f101E93b906" as const;
const STRANGER = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" as const;
const NOW = 1_800_000_000;
const ONE_YEAR = 365 * 24 * 3600;
// OSOBNO (bit 0) + PLOVILO (bit 3)
const CATEGORIES = 0b1001;

const artifacts = {
  wasm: path.resolve("public", ASSESSOR_ARTIFACT_PATHS.wasm.slice(1)),
  zkey: path.resolve("public", ASSESSOR_ARTIFACT_PATHS.zkey.slice(1)),
};
const vkey = JSON.parse(readFileSync(path.resolve("public", ASSESSOR_ARTIFACT_PATHS.vkey.slice(1)), "utf8"));

async function issue(
  overrides: Partial<{ secret: string; expiry: number; key: string; name: string }> = {}
): Promise<AssessorCredentialData> {
  const secret = overrides.secret ?? generateAssessorSecret();
  const issued = await signAssessorCredential(
    {
      name: overrides.name ?? "Ivan Horvat",
      categories: CATEGORIES,
      expiry: overrides.expiry ?? NOW + ONE_YEAR,
      licenceHash: await hashLicence("HR-PROC-2026-0042"),
      assessorCommitment: await assessorCommitment(secret),
    },
    overrides.key ?? ISSUER_KEY
  );
  // Round-trip through JSON: the Credential is exported to and imported from a backup file.
  return JSON.parse(JSON.stringify({ ...issued, assessorSecret: secret }));
}

describe("encodeAssessorName", () => {
  it("packs a UTF-8 name into one field element, big-endian", () => {
    expect(encodeAssessorName("Ab")).toBe(String(0x4162));
    expect(encodeAssessorName("Č")).toBe(String(0xc48c));
  });

  it("rejects names longer than 31 UTF-8 bytes", () => {
    expect(() => encodeAssessorName("a".repeat(31))).not.toThrow();
    // 16 x "Č" = 32 bytes although only 16 characters.
    expect(() => encodeAssessorName("Č".repeat(16))).toThrow(/31/);
    expect(() => encodeAssessorName("")).toThrow();
  });
});

describe("assessorCredential circuit (Groth16)", () => {
  it("proves a valid Issuer Credential bound to the Assessor wallet", async () => {
    const credential = await issue();
    const result = await proveAssessorCredential(credential, ASSESSOR, NOW, artifacts);

    expect(await snarkjs.groth16.verify(vkey, result.publicSignals, result.proof)).toBe(true);
    const issuer = await getIssuerPublicKey(ISSUER_KEY);
    // Public signal order is the contract ABI: [nullifier, Ax, Ay, nameField, categories, expiry, now, wallet]
    expect(result.publicSignals).toEqual([
      result.nullifier,
      issuer.ax,
      issuer.ay,
      String(0x4976616e20486f72766174n), // "Ivan Horvat"
      String(CATEGORIES),
      String(NOW + ONE_YEAR),
      String(NOW),
      BigInt(ASSESSOR).toString(),
    ]);
  });

  it("derives the nullifier deterministically from assessorSecret", async () => {
    const secret = generateAssessorSecret();
    const first = await proveAssessorCredential(await issue({ secret }), ASSESSOR, NOW, artifacts);
    const reissued = await proveAssessorCredential(
      await issue({ secret, expiry: NOW + 2 * ONE_YEAR }),
      STRANGER,
      NOW + 60,
      artifacts
    );
    const otherAssessor = await proveAssessorCredential(await issue(), ASSESSOR, NOW, artifacts);

    expect(reissued.nullifier).toBe(first.nullifier);
    expect(otherAssessor.nullifier).not.toBe(first.nullifier);
  });

  it("rejects an expired Credential", async () => {
    const credential = await issue({ expiry: NOW });
    await expect(proveAssessorCredential(credential, ASSESSOR, NOW, artifacts)).rejects.toThrow();
  });

  it("rejects a Credential signed by a key other than the Issuer key", async () => {
    const forged = await issue({ key: OTHER_KEY });
    const claimed = { ...forged, issuerKey: await getIssuerPublicKey(ISSUER_KEY) };
    await expect(proveAssessorCredential(claimed, ASSESSOR, NOW, artifacts)).rejects.toThrow();
  });

  it("rejects a name or categories other than the signed ones", async () => {
    const credential = await issue();
    await expect(
      proveAssessorCredential({ ...credential, name: "Marko Marić" }, ASSESSOR, NOW, artifacts)
    ).rejects.toThrow();
    await expect(
      proveAssessorCredential({ ...credential, categories: 0b1111 }, ASSESSOR, NOW, artifacts)
    ).rejects.toThrow();
  });

  it("does not verify when nameField, categories or wallet is swapped after proving", async () => {
    const result = await proveAssessorCredential(await issue(), ASSESSOR, NOW, artifacts);
    const swaps: Array<[number, string]> = [
      [3, encodeAssessorName("Marko Marić")],
      [4, String(0b1111)],
      [7, BigInt(STRANGER).toString()],
    ];
    for (const [index, value] of swaps) {
      const tampered = [...result.publicSignals];
      tampered[index] = value;
      expect(await snarkjs.groth16.verify(vkey, tampered, result.proof)).toBe(false);
    }
  });
});
