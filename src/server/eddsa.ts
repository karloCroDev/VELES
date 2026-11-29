import { buildEddsa } from "circomlibjs";
import type { EddsaPublicKey, EddsaSignature } from "@/lib/zk";

type Eddsa = Awaited<ReturnType<typeof buildEddsa>>;
let eddsaPromise: Promise<Eddsa> | null = null;

function getEddsa(): Promise<Eddsa> {
  return (eddsaPromise ??= buildEddsa());
}

/** Reads a 32-byte hex BabyJubJub private key from the argument or the named env variable. */
export function eddsaPrivateKey(envName: string, privateKeyHex?: string): Buffer {
  const hex = (privateKeyHex ?? process.env[envName] ?? "").replace(/^0x/, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(`${envName} must be 32 bytes of hex`);
  }
  return Buffer.from(hex, "hex");
}

/** BabyJubJub public key as decimal strings. */
export async function eddsaPublicKey(key: Buffer): Promise<EddsaPublicKey> {
  const eddsa = await getEddsa();
  const [ax, ay] = eddsa.prv2pub(key);
  return { ax: eddsa.F.toObject(ax).toString(), ay: eddsa.F.toObject(ay).toString() };
}

/** EdDSA-Poseidon signature over one field element. */
export async function eddsaSignPoseidon(key: Buffer, message: bigint): Promise<EddsaSignature> {
  const eddsa = await getEddsa();
  const signature = eddsa.signPoseidon(key, eddsa.F.e(message));
  return {
    r8x: eddsa.F.toObject(signature.R8[0]).toString(),
    r8y: eddsa.F.toObject(signature.R8[1]).toString(),
    s: signature.S.toString(),
  };
}
