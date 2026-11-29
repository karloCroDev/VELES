/**
 * Issuer Assessor Credential: secret generation, Poseidon hashing, and Groth16 proving for the
 * `assessorCredential` circuit. Runs in the browser (Assessor registers) and in Node tests.
 */
import {
  SNARK_SCALAR_FIELD,
  packUtf8,
  poseidonHash,
  proveGroth16,
  type EddsaPublicKey,
  type EddsaSignature,
  type Groth16Calldata,
} from "@/lib/zk";

/** Static artifacts built by `pnpm build:circuits` into `public/circuits/`. */
export const ASSESSOR_ARTIFACT_PATHS = {
  wasm: "/circuits/assessorCredential.wasm",
  zkey: "/circuits/assessorCredential.zkey",
  vkey: "/circuits/assessorCredential.vkey.json",
} as const;

/** Issuer BabyJubJub public key. */
export type IssuerPublicKey = EddsaPublicKey;

/** Fields the Issuer signs. The Issuer never sees `assessorSecret`, only its commitment. */
export interface AssessorCredentialFields {
  /** Display name, <= 31 UTF-8 bytes (public on-chain as `nameField`). */
  name: string;
  /** Certification bitmask over asset category indices (see `ASSET_CATEGORIES`). */
  categories: number;
  /** Unix seconds. */
  expiry: number;
  licenceHash: string;
  assessorCommitment: string;
}

/** What the Issuer returns to the Assessor after approval. */
export type IssuedAssessorCredential = AssessorCredentialFields & {
  issuerKey: IssuerPublicKey;
  signature: EddsaSignature;
};

/** The Assessor's JSON backup: the issued Credential plus the locally generated secret. */
export type AssessorCredentialData = IssuedAssessorCredential & { assessorSecret: string };

export interface AssessorProof {
  proof: unknown;
  publicSignals: string[];
  nullifier: string;
  /** Arguments for `AssessorRegistry` / the Solidity verifier. */
  calldata: Groth16Calldata;
}

/** Random field element; never leaves the Assessor's device except in their own JSON backup. */
export function generateAssessorSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const value = bytes.reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n);
  return (value % SNARK_SCALAR_FIELD).toString();
}

/** assessorCommitment = Poseidon(assessorSecret), sent with the application. */
export async function assessorCommitment(assessorSecret: string): Promise<string> {
  return (await poseidonHash([BigInt(assessorSecret)])).toString();
}

/** Encodes the Assessor name into one field element; throws when it exceeds 31 UTF-8 bytes. */
export function encodeAssessorName(name: string): string {
  return packUtf8(name, 1)[0].toString();
}

/** Poseidon hash of the licence number (UTF-8, <= 93 bytes); the number itself stays private. */
export async function hashLicence(licenceNumber: string): Promise<string> {
  return (await poseidonHash(packUtf8(licenceNumber.trim(), 3))).toString();
}

/** Message the Issuer signs: Poseidon(licenceHash, nameField, categories, expiry, assessorCommitment). */
export async function assessorCredentialMessage(fields: AssessorCredentialFields): Promise<bigint> {
  return poseidonHash([
    BigInt(fields.licenceHash),
    BigInt(encodeAssessorName(fields.name)),
    BigInt(fields.categories),
    BigInt(fields.expiry),
    BigInt(fields.assessorCommitment),
  ]);
}

/**
 * Generates a Groth16 proof bound to `wallet` (the future `msg.sender`) at time `now`.
 * Public signals: [nullifier, issuerAx, issuerAy, nameField, categories, expiry, now, wallet].
 * Throws when the Credential is expired, altered, or signed by another key.
 */
export async function proveAssessorCredential(
  credential: AssessorCredentialData,
  wallet: `0x${string}`,
  now: number,
  artifacts: { wasm: string; zkey: string } = ASSESSOR_ARTIFACT_PATHS
): Promise<AssessorProof> {
  const input = {
    issuerAx: credential.issuerKey.ax,
    issuerAy: credential.issuerKey.ay,
    nameField: encodeAssessorName(credential.name),
    categories: String(credential.categories),
    expiry: String(credential.expiry),
    now: String(now),
    wallet: BigInt(wallet).toString(),
    licenceHash: credential.licenceHash,
    assessorSecret: credential.assessorSecret,
    sigR8x: credential.signature.r8x,
    sigR8y: credential.signature.r8y,
    sigS: credential.signature.s,
  };
  const { proof, publicSignals, calldata } = await proveGroth16(input, artifacts);
  return { proof, publicSignals, nullifier: publicSignals[0], calldata };
}
