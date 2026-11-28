/**
 * Registry ownership Credential: shape, Poseidon hashing, and Groth16 proving for the
 * `ownershipCredential` circuit. Runs in the browser (Client proves ownership) and in Node tests.
 */
import { buildPoseidon } from "circomlibjs";
import * as snarkjs from "snarkjs";

/** Static artifacts built by `pnpm build:circuits` into `public/circuits/`. */
export const OWNERSHIP_ARTIFACT_PATHS = {
  wasm: "/circuits/ownershipCredential.wasm",
  zkey: "/circuits/ownershipCredential.zkey",
  vkey: "/circuits/ownershipCredential.vkey.json",
} as const;

/** BN254 scalar field order: every circuit signal must stay below it. */
export const SNARK_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** Registry BabyJubJub public key. */
// A type alias, not an interface, so it stays assignable to Prisma `Json`.
export type RegistryPublicKey = { ax: string; ay: string };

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
  signature: { r8x: string; r8y: string; s: string };
}

export interface OwnershipProof {
  proof: unknown;
  publicSignals: string[];
  vehicleCommitment: string;
  /** Arguments for `JobMarket.postJob` / the Solidity verifier. */
  calldata: {
    a: readonly [bigint, bigint];
    b: readonly [readonly [bigint, bigint], readonly [bigint, bigint]];
    c: readonly [bigint, bigint];
  };
}

type Poseidon = Awaited<ReturnType<typeof buildPoseidon>>;
let poseidonPromise: Promise<Poseidon> | null = null;

async function poseidonHash(inputs: bigint[]): Promise<bigint> {
  poseidonPromise ??= buildPoseidon();
  const poseidon = await poseidonPromise;
  return poseidon.F.toObject(poseidon(inputs)) as bigint;
}

const CHUNK_BYTES = 31;
const MAX_IDENTIFIER_BYTES = CHUNK_BYTES * 3;

/** Poseidon hash of a normalized VIN, registration plate, or vessel number (UTF-8, <= 93 bytes). */
export async function hashAssetIdentifier(identifier: string): Promise<string> {
  const bytes = new TextEncoder().encode(identifier);
  if (bytes.length === 0 || bytes.length > MAX_IDENTIFIER_BYTES) {
    throw new Error("Asset identifier must be 1-93 UTF-8 bytes");
  }
  const chunks = [0n, 0n, 0n];
  bytes.forEach((byte, i) => {
    chunks[Math.floor(i / CHUNK_BYTES)] = (chunks[Math.floor(i / CHUNK_BYTES)] << 8n) | BigInt(byte);
  });
  return (await poseidonHash(chunks)).toString();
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
  const { proof, publicSignals } = (await snarkjs.groth16.fullProve(input, artifacts.wasm, artifacts.zkey)) as {
    proof: { pi_a: string[]; pi_b: string[][]; pi_c: string[] };
    publicSignals: string[];
  };
  const n = (x: string) => BigInt(x);
  return {
    proof,
    publicSignals,
    vehicleCommitment: publicSignals[0],
    calldata: {
      a: [n(proof.pi_a[0]), n(proof.pi_a[1])],
      // The Solidity verifier expects each G2 coordinate pair reversed.
      b: [
        [n(proof.pi_b[0][1]), n(proof.pi_b[0][0])],
        [n(proof.pi_b[1][1]), n(proof.pi_b[1][0])],
      ],
      c: [n(proof.pi_c[0]), n(proof.pi_c[1])],
    },
  };
}
