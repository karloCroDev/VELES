import {
  assessorCredentialMessage,
  type AssessorCredentialFields,
  type IssuedAssessorCredential,
  type IssuerPublicKey,
} from "@/lib/assessor-credential";
import { eddsaPrivateKey, eddsaPublicKey, eddsaSignPoseidon } from "@/server/eddsa";

const ENV_KEY = "ISSUER_EDDSA_PRIVATE_KEY";

/** Issuer BabyJubJub public key as decimal strings (stored in `AssessorRegistry`). */
export async function getIssuerPublicKey(privateKeyHex?: string): Promise<IssuerPublicKey> {
  return eddsaPublicKey(eddsaPrivateKey(ENV_KEY, privateKeyHex));
}

/** Signs an Assessor Credential with EdDSA-Poseidon (BabyJubJub). */
export async function signAssessorCredential(
  fields: AssessorCredentialFields,
  privateKeyHex?: string
): Promise<IssuedAssessorCredential> {
  const key = eddsaPrivateKey(ENV_KEY, privateKeyHex);
  const message = await assessorCredentialMessage(fields);
  return {
    name: fields.name,
    categories: fields.categories,
    expiry: fields.expiry,
    licenceHash: fields.licenceHash,
    assessorCommitment: fields.assessorCommitment,
    issuerKey: await eddsaPublicKey(key),
    signature: await eddsaSignPoseidon(key, message),
  };
}
