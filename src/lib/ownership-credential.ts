/**
 * Registry ownership Credential: shape, Poseidon hashing, and Groth16 proving for the
 * `ownershipCredential` circuit. Runs in the browser (Client proves ownership) and in Node tests.
 */
import {
  poseidonHash,
  packUtf8,
  proveGroth16,
  type EddsaPublicKey,
  type EddsaSignature,
  type Groth16Calldata,
} from "@/lib/zk";

export { SNARK_SCALAR_FIELD } from "@/lib/zk";

/** Static artifacts built by `pnpm build:circuits` into `public/circuits/`. */
export const OWNERSHIP_ARTIFACT_PATHS = {
  wasm: "/circuits/ownershipCredential.wasm",
  zkey: "/circuits/ownershipCredential.zkey",
  vkey: "/circuits/ownershipCredential.vkey.json",
} as const;

/** Registry BabyJubJub public key. */
export type RegistryPublicKey = EddsaPublicKey;

/** Decimal-string field elements, ready for JSON download and circuit input. */
export interface OwnershipCredentialData {
  /** The Client's wallet; the proof only verifies for this `msg.sender`. */
  clientAddress: `0x${string}`;
  /** Asset category bit index (see `ASSET_CATEGORIES`). */
  category: number;
  vinHash: string;
  salt: string;
  /** Unix seconds. */
  expiry: number;
  registryKey: RegistryPublicKey;
  signature: EddsaSignature;
}

export interface OwnershipProof {
  proof: unknown;
  publicSignals: string[];
  vehicleCommitment: string;
  /** Arguments for `JobMarket.postJob` / the Solidity verifier. */
  calldata: Groth16Calldata;
}

/** Poseidon hash of a normalized VIN, registration plate, or vessel number (UTF-8, <= 93 bytes). */
export async function hashAssetIdentifier(identifier: string): Promise<string> {
  return (await poseidonHash(packUtf8(identifier, 3))).toString();
}

/** Message the Registry signs: Poseidon(vinHash, category, salt, Poseidon(clientAddress), expiry). */
export async function ownershipCredentialMessage(fields: {
  clientAddress: `0x${string}`;
  category: number;
  vinHash: string;
  salt: string;
  expiry: number;
}): Promise<bigint> {
  const ownerCommitment = await poseidonHash([BigInt(fields.clientAddress)]);
  return poseidonHash([
    BigInt(fields.vinHash),
    BigInt(fields.category),
    BigInt(fields.salt),
    ownerCommitment,
    BigInt(fields.expiry),
  ]);
}

/**
 * Generates a Groth16 ownership proof bound to `wallet` (the future `msg.sender`) at time `now`.
 * Throws when the Credential is expired, signed by another key, or belongs to another wallet.
 */
export async function proveOwnership(
  credential: OwnershipCredentialData,
  wallet: `0x${string}`,
  now: number,
  artifacts: { wasm: string; zkey: string } = OWNERSHIP_ARTIFACT_PATHS
): Promise<OwnershipProof> {
  const input = {
    registryAx: credential.registryKey.ax,
    registryAy: credential.registryKey.ay,
    category: String(credential.category),
    now: String(now),
    wallet: BigInt(wallet).toString(),
    vinHash: credential.vinHash,
    salt: credential.salt,
    expiry: String(credential.expiry),
    sigR8x: credential.signature.r8x,
    sigR8y: credential.signature.r8y,
    sigS: credential.signature.s,
  };
  const { proof, publicSignals, calldata } = await proveGroth16(input, artifacts);
  return { proof, publicSignals, vehicleCommitment: publicSignals[0], calldata };
}
