/**
 * BabyJubJub EdDSA key generation and public key derivation for the Issuer and Registry.
 * Matches `circomlibjs` `buildEddsa().prv2pub` and `src/server/eddsa.ts`.
 */
import { buildEddsa } from "circomlibjs";
import type { EddsaPublicKey } from "@/lib/zk";

export interface EddsaKeyPair {
  privateKey: `0x${string}`;
  publicKey: EddsaPublicKey;
}

type Eddsa = Awaited<ReturnType<typeof buildEddsa>>;
let eddsaPromise: Promise<Eddsa> | null = null;

function getEddsa(): Promise<Eddsa> {
  return (eddsaPromise ??= buildEddsa());
}

/** Validates and normalizes a 32-byte EdDSA private key to `0x`-prefixed lowercase hex. */
export function normalizeEddsaPrivateKeyHex(
  privateKeyHex: string,
  label = "EdDSA private key"
): `0x${string}` {
  const hex = privateKeyHex.trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(`${label} must be 32 bytes of hex`);
  }
  return `0x${hex.toLowerCase()}`;
}

function hexToBytes(normalizedHex: `0x${string}`): Uint8Array {
  const hex = normalizedHex.slice(2);
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Generates a cryptographically secure random 32-byte hex private key (`0x`-prefixed). */
export function generateEddsaPrivateKeyHex(): `0x${string}` {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `0x${hex}`;
}

/** Derives BabyJubJub EdDSA public key coordinates (`ax`, `ay` decimal strings) from a 32-byte hex private key. */
export async function deriveEddsaPublicKey(privateKeyHex: string): Promise<EddsaPublicKey> {
  const normalized = normalizeEddsaPrivateKeyHex(privateKeyHex);
  const eddsa = await getEddsa();
  const [ax, ay] = eddsa.prv2pub(hexToBytes(normalized));
  return {
    ax: eddsa.F.toObject(ax).toString(),
    ay: eddsa.F.toObject(ay).toString(),
  };
}

/** Generates a fresh 32-byte private key and derives its BabyJubJub public key coordinates. */
export async function generateEddsaKeyPair(): Promise<EddsaKeyPair> {
  const privateKey = generateEddsaPrivateKeyHex();
  const publicKey = await deriveEddsaPublicKey(privateKey);
  return { privateKey, publicKey };
}

/** Formats ready-to-paste `.env` lines for Issuer and Registry EdDSA keys. */
export function formatEddsaEnvBlock(keys: {
  issuer: EddsaKeyPair;
  registry: EddsaKeyPair;
}): string {
  return [
    "# EdDSA BabyJubJub Signing Keys (Issuer & Registry)",
    `ISSUER_EDDSA_PRIVATE_KEY=${keys.issuer.privateKey}`,
    `ISSUER_PUBLIC_KEY_AX=${keys.issuer.publicKey.ax}`,
    `ISSUER_PUBLIC_KEY_AY=${keys.issuer.publicKey.ay}`,
    `REGISTRY_EDDSA_PRIVATE_KEY=${keys.registry.privateKey}`,
    `REGISTRY_PUBLIC_KEY_AX=${keys.registry.publicKey.ax}`,
    `REGISTRY_PUBLIC_KEY_AY=${keys.registry.publicKey.ay}`,
  ].join("\n");
}
