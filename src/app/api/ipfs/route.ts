import { NextResponse } from "next/server";
import { pinFile } from "@/server/adapters/pinata";
import { MAX_ENCRYPTED_UPLOAD_BYTES } from "@/server/jobs";
import { SESSION_COOKIE_NAME, parseCookieHeader, requireAuthSession } from "@/server/siwe-session";

/** IPFS proxy: pins Client-encrypted bytes (raw request body) to Pinata. Requires a SIWE session. */
export async function POST(request: Request): Promise<NextResponse> {
  let address: string;
  try {
    ({ address } = await requireAuthSession(parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME)));
  } catch {
    return NextResponse.json({ error: "Unauthorized: valid SIWE session required" }, { status: 401 });
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_ENCRYPTED_UPLOAD_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0) {
    return NextResponse.json({ error: "Empty payload" }, { status: 400 });
  }
  if (bytes.length > MAX_ENCRYPTED_UPLOAD_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  try {
    const { cid } = await pinFile(bytes, `veles-${address}-${Date.now()}.bin`);
    return NextResponse.json({ cid }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "IPFS upload failed" }, { status: 502 });
  }
}
