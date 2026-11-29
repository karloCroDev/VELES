import { describe, expect, it } from "vitest";
import { encryptJobPayload } from "@/lib/job-encryption";
import { decryptReportPdf } from "@/components/admin/report";

const PDF = new TextEncoder().encode("%PDF-1.7\nAssessment Report\n%%EOF");

/** AES-256-GCM with the Job description layout (12-byte IV || ciphertext+tag), key as base64. */
async function sealRaw(plaintext: Uint8Array<ArrayBuffer>): Promise<{ ciphertext: Uint8Array<ArrayBuffer>; key: string }> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  const ciphertext = new Uint8Array(12 + sealed.length);
  ciphertext.set(iv);
  ciphertext.set(sealed, 12);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  return { ciphertext, key: btoa(String.fromCharCode(...raw)) };
}

describe("decryptReportPdf", () => {
  it("decrypts a raw encrypted PDF", async () => {
    const { ciphertext, key } = await sealRaw(PDF);
    expect(await decryptReportPdf(ciphertext, key)).toEqual(PDF);
  });

  it("extracts the PDF from a payload sealed with encryptJobPayload", async () => {
    const { ciphertext, key } = await encryptJobPayload({
      description: "",
      photos: [{ name: "izvjestaj.pdf", type: "application/pdf", data: btoa(String.fromCharCode(...PDF)) }],
    });
    expect(await decryptReportPdf(ciphertext, key)).toEqual(PDF);
  });

  it("rejects a wrong key and a payload without a PDF", async () => {
    const { ciphertext } = await sealRaw(PDF);
    const other = await sealRaw(PDF);
    await expect(decryptReportPdf(ciphertext, other.key)).rejects.toThrow();
    const noPdf = await encryptJobPayload({ description: "x", photos: [] });
    await expect(decryptReportPdf(noPdf.ciphertext, noPdf.key)).rejects.toThrow(/PDF/);
  });
});
