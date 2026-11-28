import { createHmac } from "node:crypto";
import { buildEddsa } from "circomlibjs";
import {
  ownershipCredentialMessage,
  type OwnershipCredentialData,
} from "@/lib/ownership-credential";

/** BN254 scalar field order: every circuit signal must stay below it. */
const SNARK_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

type Eddsa = Awaited<ReturnType<typeof buildEddsa>>;
let eddsaPromise: Promise<Eddsa> | null = null;

function registryPrivateKey(privateKeyHex?: string): Buffer {
  const hex = (privateKeyHex ?? process.env.REGISTRY_EDDSA_PRIVATE_KEY ?? "").replace(/^0x/, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("REGISTRY_EDDSA_PRIVATE_KEY must be 32 bytes of hex");
  }
  return Buffer.from(hex, "hex");
}

/** Registry BabyJubJub public key as decimal strings (stored in `JobMarket`). */
export async function getRegistryPublicKey(privateKeyHex?: string): Promise<{ ax: string; ay: string }> {
  eddsaPromise ??= buildEddsa();
  const eddsa = await eddsaPromise;
  const [ax, ay] = eddsa.prv2pub(registryPrivateKey(privateKeyHex));
  return { ax: eddsa.F.toObject(ax).toString(), ay: eddsa.F.toObject(ay).toString() };
}

/**
 * Salt is derived from the Registry key and vinHash, so re-issued Credentials keep the same
 * `vehicleCommitment` while the commitment cannot be brute-forced from a known VIN.
 */
function deriveSalt(key: Buffer, vinHash: string): string {
  const digest = createHmac("sha256", key).update(`veles-registry-salt:${vinHash}`).digest("hex");
  return (BigInt(`0x${digest}`) % SNARK_FIELD).toString();
}

/** Signs a Registry ownership Credential with EdDSA-Poseidon (BabyJubJub). */
export async function signOwnershipCredential(
  fields: { owner: `0x${string}`; category: number; vinHash: string; expiry: number },
  privateKeyHex?: string
): Promise<OwnershipCredentialData> {
  eddsaPromise ??= buildEddsa();
  const eddsa = await eddsaPromise;
  const key = registryPrivateKey(privateKeyHex);
  const salt = deriveSalt(key, fields.vinHash);
  const message = await ownershipCredentialMessage({ ...fields, salt });
  const signature = eddsa.signPoseidon(key, eddsa.F.e(message));

  return {
    owner: fields.owner,
    category: fields.category,
    vinHash: fields.vinHash,
    salt,
    expiry: fields.expiry,
    registryKey: await getRegistryPublicKey(privateKeyHex),
    signature: {
      r8x: eddsa.F.toObject(signature.R8[0]).toString(),
      r8y: eddsa.F.toObject(signature.R8[1]).toString(),
      s: signature.S.toString(),
    },
  };
}
