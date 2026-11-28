/** Pinata IPFS adapter. Tests stub this module; it only ever receives ciphertext. */
export async function pinFile(bytes: Uint8Array, name: string): Promise<{ cid: string }> {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) {
    throw new Error("PINATA_JWT is not configured");
  }
  const form = new FormData();
  form.append("network", "public");
  form.append("file", new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }), name);

  const response = await fetch("https://uploads.pinata.cloud/v3/files", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });
  if (!response.ok) {
    throw new Error(`Pinata upload failed with HTTP ${response.status}`);
  }
  const body = (await response.json()) as { data: { cid: string } };
  return { cid: body.data.cid };
}
