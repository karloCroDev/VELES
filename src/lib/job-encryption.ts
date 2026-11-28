/**
 * Client-side AES-256-GCM encryption of a Job's detailed description and damage photos (WebCrypto).
 * Ciphertext layout: 12-byte IV || AES-GCM ciphertext+tag. Only the ciphertext goes to IPFS.
 */
import { keccak256 } from "viem";

export interface JobPayload {
  description: string;
  photos: { name: string; type: string; data: string /* base64 */ }[];
}

const IV_BYTES = 12;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

export async function fileToPhoto(file: File): Promise<JobPayload["photos"][number]> {
  return { name: file.name, type: file.type, data: toBase64(new Uint8Array(await file.arrayBuffer())) };
}

/** Encrypts the payload with a fresh key; `descriptionHash` (keccak256 of the ciphertext) goes on chain. */
export async function encryptJobPayload(payload: JobPayload): Promise<{
  ciphertext: Uint8Array<ArrayBuffer>;
  key: string;
  descriptionHash: `0x${string}`;
}> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  const ciphertext = new Uint8Array(IV_BYTES + sealed.length);
  ciphertext.set(iv);
  ciphertext.set(sealed, IV_BYTES);
  return {
    ciphertext,
    key: toBase64(new Uint8Array(await crypto.subtle.exportKey("raw", key))),
    descriptionHash: keccak256(ciphertext),
  };
}

export async function decryptJobPayload(ciphertext: Uint8Array<ArrayBuffer>, key: string): Promise<JobPayload> {
  const cryptoKey = await crypto.subtle.importKey("raw", fromBase64(key), "AES-GCM", false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: ciphertext.slice(0, IV_BYTES) },
    cryptoKey,
    ciphertext.slice(IV_BYTES)
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as JobPayload;
}
