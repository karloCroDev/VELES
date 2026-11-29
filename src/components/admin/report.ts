/**
 * Browser decryption of an encrypted Assessment Report for the Super Admin dispute review.
 * Same AES-256-GCM layout as the Job description (12-byte IV || ciphertext+tag, base64 raw key).
 */
import type { JobPayload } from "@/lib/job-encryption";

const IV_BYTES = 12;
const PDF_MAGIC = "%PDF";

const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

/** Returns the PDF bytes, whether the Assessor sealed the raw PDF or a `JobPayload` holding it. */
export async function decryptReportPdf(ciphertext: Uint8Array<ArrayBuffer>, key: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey("raw", fromBase64(key), "AES-GCM", false, ["decrypt"]);
  const plaintext = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ciphertext.slice(0, IV_BYTES) },
      cryptoKey,
      ciphertext.slice(IV_BYTES)
    )
  );
  if (new TextDecoder().decode(plaintext.slice(0, PDF_MAGIC.length)) === PDF_MAGIC) return plaintext;
  let payload: JobPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(plaintext)) as JobPayload;
  } catch {
    throw new Error("Izvještaj nije PDF.");
  }
  const pdf = payload.photos?.find((file) => file.type === "application/pdf");
  if (!pdf) throw new Error("Izvještaj ne sadrži PDF.");
  return fromBase64(pdf.data);
}
