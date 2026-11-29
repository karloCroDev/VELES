/**
 * Shared ZK helpers for the Credential circuits: Poseidon, UTF-8 packing, and Groth16 proving to
 * Solidity verifier calldata. Runs in the browser and in Node tests.
 */
import { buildPoseidon } from "circomlibjs";
import * as snarkjs from "snarkjs";

/** BN254 scalar field order: every circuit signal must stay below it. */
export const SNARK_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** BabyJubJub public key of an Issuer or Registry, as decimal strings. */
// A type alias, not an interface, so it stays assignable to Prisma `Json`.
export type EddsaPublicKey = { ax: string; ay: string };

/** EdDSA-Poseidon signature, as decimal strings. */
export type EddsaSignature = { r8x: string; r8y: string; s: string };

/** Arguments for a snarkjs-generated Solidity Groth16 verifier. */
export interface Groth16Calldata {
  a: readonly [bigint, bigint];
  b: readonly [readonly [bigint, bigint], readonly [bigint, bigint]];
  c: readonly [bigint, bigint];
}

type Poseidon = Awaited<ReturnType<typeof buildPoseidon>>;
let poseidonPromise: Promise<Poseidon> | null = null;

export async function poseidonHash(inputs: bigint[]): Promise<bigint> {
  poseidonPromise ??= buildPoseidon();
  const poseidon = await poseidonPromise;
  return poseidon.F.toObject(poseidon(inputs)) as bigint;
}

/** One field element holds 31 bytes without exceeding the BN254 scalar field. */
export const FIELD_BYTES = 31;

/** Packs UTF-8 text into `chunks` big-endian field elements of 31 bytes each. */
export function packUtf8(text: string, chunks: number): bigint[] {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0 || bytes.length > FIELD_BYTES * chunks) {
    throw new Error(`Text must be 1-${FIELD_BYTES * chunks} UTF-8 bytes`);
  }
  const fields = new Array<bigint>(chunks).fill(0n);
  bytes.forEach((byte, i) => {
    const chunk = Math.floor(i / FIELD_BYTES);
    fields[chunk] = (fields[chunk] << 8n) | BigInt(byte);
  });
  return fields;
}

/** Runs `groth16.fullProve` and converts the proof to Solidity verifier calldata. */
export async function proveGroth16(
  input: Record<string, string>,
  artifacts: { wasm: string; zkey: string }
): Promise<{ proof: unknown; publicSignals: string[]; calldata: Groth16Calldata }> {
  const { proof, publicSignals } = (await snarkjs.groth16.fullProve(input, artifacts.wasm, artifacts.zkey)) as {
    proof: { pi_a: string[]; pi_b: string[][]; pi_c: string[] };
    publicSignals: string[];
  };
  const n = (x: string) => BigInt(x);
  return {
    proof,
    publicSignals,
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
