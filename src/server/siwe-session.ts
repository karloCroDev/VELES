import { createHmac, timingSafeEqual } from "node:crypto";
import { SiweMessage, generateNonce } from "siwe";
import { getAddress } from "viem";
import { prisma } from "@/server/db";

export const SESSION_COOKIE_NAME = "veles_session";
export const SUPPORTED_SIWE_CHAIN_IDS = [31337, 11155111] as const;

const DEFAULT_NONCE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface AuthenticatedSession {
  id: string;
  address: `0x${string}`;
  expiresAt: string;
}

export class AuthUnauthorizedError extends Error {
  readonly status = 401;

  constructor(message = "Unauthorized: valid SIWE session required") {
    super(message);
    this.name = "AuthUnauthorizedError";
  }
}

function getSessionSecret(secret?: string): string {
  return secret ?? process.env.SESSION_SECRET ?? "change-me-in-development";
}

function computeSessionHmac(sessionId: string, secret?: string): string {
  return createHmac("sha256", getSessionSecret(secret))
    .update(sessionId)
    .digest("hex");
}

export function signSessionToken(sessionId: string, secret?: string): string {
  const hmacHex = computeSessionHmac(sessionId, secret);
  return `${sessionId}.${hmacHex}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  secret?: string
): string | null {
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [sessionId, providedHmacHex] = parts;
  if (!sessionId || !providedHmacHex) {
    return null;
  }

  const expectedHmacHex = computeSessionHmac(sessionId, secret);
  if (providedHmacHex.length !== expectedHmacHex.length) {
    return null;
  }

  try {
    const providedBuf = Buffer.from(providedHmacHex, "utf8");
    const expectedBuf = Buffer.from(expectedHmacHex, "utf8");
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return null;
    }
    return sessionId;
  } catch {
    return null;
  }
}

export async function createSiweNonceRecord(ttlMs = DEFAULT_NONCE_TTL_MS): Promise<{
  nonce: string;
  sessionId: string;
  expiresAt: Date;
}> {
  const nonce = generateNonce();
  const expiresAt = new Date(Date.now() + ttlMs);
  const record = await prisma.session.create({
    data: {
      nonce,
      address: null,
      expiresAt,
    },
  });

  return {
    nonce: record.nonce,
    sessionId: record.id,
    expiresAt: record.expiresAt,
  };
}

export interface SiweMessageBuildResult {
  domain: string;
  address: `0x${string}`;
  statement: string;
  uri: string;
  version: "1";
  chainId: number;
  nonce: string;
  issuedAt: string;
  message: string;
}

export function buildSiweMessageParams(params: {
  address: string;
  chainId: number;
  nonce: string;
  domain?: string;
  uri?: string;
}): SiweMessageBuildResult {
  const checksumAddress = getAddress(params.address);
  const domain = params.domain || "localhost:3000";
  const uri = params.uri || "http://localhost:3000";
  const statement = "Sign in with Ethereum to VELES (ProcjenaLink).";
  const version = "1" as const;
  const issuedAt = new Date().toISOString();

  const siweMessage = new SiweMessage({
    domain,
    address: checksumAddress,
    statement,
    uri,
    version,
    chainId: params.chainId,
    nonce: params.nonce,
    issuedAt,
  });

  return {
    domain,
    address: checksumAddress,
    statement,
    uri,
    version,
    chainId: params.chainId,
    nonce: params.nonce,
    issuedAt,
    message: siweMessage.prepareMessage(),
  };
}

export async function verifySiweAndCreateSession(params: {
  message: string;
  signature: string;
  sessionTtlMs?: number;
}): Promise<{
  session: {
    id: string;
    address: `0x${string}`;
    chainId: number;
    expiresAt: Date;
  };
  token: string;
}> {
  const siweMessage = new SiweMessage(params.message);
  const verifyResult = await siweMessage.verify({
    signature: params.signature,
  });

  if (!verifyResult.success) {
    throw new Error("Invalid SIWE signature");
  }

  if (
    !SUPPORTED_SIWE_CHAIN_IDS.includes(
      siweMessage.chainId as (typeof SUPPORTED_SIWE_CHAIN_IDS)[number]
    )
  ) {
    throw new Error(
      `Unsupported chainId ${siweMessage.chainId}: only Anvil (31337) and Sepolia (11155111) are allowed`
    );
  }

  const pendingSession = await prisma.session.findUnique({
    where: { nonce: siweMessage.nonce },
  });

  if (!pendingSession) {
    throw new Error("Invalid or already consumed SIWE nonce");
  }

  if (pendingSession.address !== null) {
    throw new Error("SIWE nonce has already been consumed");
  }

  if (pendingSession.expiresAt.getTime() <= Date.now()) {
    throw new Error("SIWE nonce has expired");
  }

  const checksumAddress = getAddress(siweMessage.address);
  const expiresAt = new Date(
    Date.now() + (params.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS)
  );
  const rotatedNonce = `consumed_${pendingSession.id}_${generateNonce()}`;

  const updated = await prisma.session.update({
    where: { id: pendingSession.id },
    data: {
      address: checksumAddress,
      nonce: rotatedNonce,
      expiresAt,
    },
  });

  return {
    session: {
      id: updated.id,
      address: checksumAddress,
      chainId: siweMessage.chainId,
      expiresAt: updated.expiresAt,
    },
    token: signSessionToken(updated.id),
  };
}

export async function getSessionFromToken(
  token: string | undefined | null
): Promise<AuthenticatedSession | null> {
  const sessionId = verifySessionToken(token);
  if (!sessionId) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
  });

  if (!session || session.address === null) {
    return null;
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    return null;
  }

  return {
    id: session.id,
    address: getAddress(session.address),
    expiresAt: session.expiresAt.toISOString(),
  };
}

export async function requireAuthSession(
  token: string | undefined | null
): Promise<AuthenticatedSession> {
  const session = await getSessionFromToken(token);
  if (!session) {
    throw new AuthUnauthorizedError();
  }
  return session;
}

export async function invalidateSessionByToken(
  token: string | undefined | null
): Promise<void> {
  const sessionId = verifySessionToken(token);
  if (!sessionId) {
    return;
  }

  await prisma.session.deleteMany({
    where: { id: sessionId },
  });
}

export async function syncSessionWithWalletAddress(params: {
  token: string | undefined | null;
  activeAddress: string | undefined | null;
}): Promise<{
  authenticated: boolean;
  session: AuthenticatedSession | null;
  invalidated: boolean;
}> {
  const session = await getSessionFromToken(params.token);
  if (!session) {
    return {
      authenticated: false,
      session: null,
      invalidated: false,
    };
  }

  if (!params.activeAddress || params.activeAddress.trim() === "") {
    await prisma.session.deleteMany({
      where: { id: session.id },
    });
    return {
      authenticated: false,
      session: null,
      invalidated: true,
    };
  }

  let normalizedActive: `0x${string}`;
  try {
    normalizedActive = getAddress(params.activeAddress);
  } catch {
    await prisma.session.deleteMany({
      where: { id: session.id },
    });
    return {
      authenticated: false,
      session: null,
      invalidated: true,
    };
  }

  if (normalizedActive !== getAddress(session.address)) {
    await prisma.session.deleteMany({
      where: { id: session.id },
    });
    return {
      authenticated: false,
      session: null,
      invalidated: true,
    };
  }

  return {
    authenticated: true,
    session,
    invalidated: false,
  };
}

