import { createHmac } from "node:crypto";
import {
  SNARK_SCALAR_FIELD,
  ownershipCredentialMessage,
  type OwnershipCredentialData,
  type RegistryPublicKey,
} from "@/lib/ownership-credential";
import { eddsaPrivateKey, eddsaPublicKey, eddsaSignPoseidon } from "@/server/eddsa";

const ENV_KEY = "REGISTRY_EDDSA_PRIVATE_KEY";

/** Registry BabyJubJub public key as decimal strings (stored in `JobMarket`). */
export async function getRegistryPublicKey(privateKeyHex?: string): Promise<RegistryPublicKey> {
  return eddsaPublicKey(eddsaPrivateKey(ENV_KEY, privateKeyHex));
}

/**
 * Salt is derived from the Registry key and vinHash, so re-issued Credentials keep the same
 * `vehicleCommitment` while the commitment cannot be brute-forced from a known VIN.
 */
function deriveSalt(key: Buffer, vinHash: string): string {
  // salt = HMAC(registryKey, vinHash): rotating the Registry key changes every `vehicleCommitment`.
  const digest = createHmac("sha256", key).update(`veles-registry-salt:${vinHash}`).digest("hex");
  return (BigInt(`0x${digest}`) % SNARK_SCALAR_FIELD).toString();
}

/** Signs a Registry ownership Credential with EdDSA-Poseidon (BabyJubJub). */
export async function signOwnershipCredential(
  fields: { clientAddress: `0x${string}`; category: number; vinHash: string; expiry: number },
  privateKeyHex?: string
): Promise<OwnershipCredentialData> {
  const key = eddsaPrivateKey(ENV_KEY, privateKeyHex);
  const salt = deriveSalt(key, fields.vinHash);
  const message = await ownershipCredentialMessage({ ...fields, salt });

  return {
    clientAddress: fields.clientAddress,
    category: fields.category,
    vinHash: fields.vinHash,
    salt,
    expiry: fields.expiry,
    registryKey: await eddsaPublicKey(key),
    signature: await eddsaSignPoseidon(key, message),
  };
}
