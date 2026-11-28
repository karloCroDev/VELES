import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SiweMessage, generateNonce } from "siwe";
import { getAddress } from "viem";
import {
  ANVIL_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
  buildSiweMessageParams,
  isSupportedChainId,
  type SiweMessageBuildResult,
} from "@/lib/web3-config";
import { prisma } from "@/server/db";

export { buildSiweMessageParams, type SiweMessageBuildResult };

export const SESSION_COOKIE_NAME = "veles_session";

/** Session token from the request cookies (Server Components and Server Actions). */
export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? null;
}
/** Pre-auth cookie binding a pending SIWE nonce to the browser that requested it. */
export const SIWE_NONCE_COOKIE_NAME = "veles_siwe_nonce";
export const SUPPORTED_SIWE_CHAIN_IDS = [
  ANVIL_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
] as const;

const DEFAULT_NONCE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SIWE_NONCE_TTL_MS = DEFAULT_NONCE_TTL_MS;

const DEV_SESSION_SECRET = "change-me-in-development";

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
  if (secret) {
    return secret;
  }
  const configured = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!configured || configured === DEV_SESSION_SECRET) {
      throw new Error(
        "SESSION_SECRET must be set to a unique value in production"
      );
    }
    return configured;
  }
  return configured || DEV_SESSION_SECRET;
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
  // Purge expired nonces and sessions so unauthenticated nonce requests cannot grow the table forever.
  await prisma.session.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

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

export async function verifySiweAndCreateSession(params: {
  message: string;
  signature: string;
  /** Host (e.g. `localhost:3000`) the request was served from; the SIWE message must be bound to it. */
  expectedDomain: string;
  /** Pending Session id from the browser's nonce cookie; the nonce must belong to it. */
  pendingSessionId: string | null | undefined;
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
  const verifyResult = await siweMessage.verify(
    {
      signature: params.signature,
      domain: params.expectedDomain,
    },
    { suppressExceptions: true }
  );

  if (!verifyResult.success) {
    throw new Error("Invalid SIWE signature or domain");
  }

  let uriHost: string | null = null;
  try {
    uriHost = new URL(siweMessage.uri).host;
  } catch {
    uriHost = null;
  }
  if (uriHost !== params.expectedDomain) {
    throw new Error("SIWE message URI does not match the expected domain");
  }

  if (!isSupportedChainId(siweMessage.chainId)) {
    throw new Error(
      `Unsupported chainId ${siweMessage.chainId}: only Anvil (${ANVIL_CHAIN_ID}) and Sepolia (${SEPOLIA_CHAIN_ID}) are allowed`
    );
  }

  const pendingSession = await prisma.session.findUnique({
    where: { nonce: siweMessage.nonce },
  });

  if (!pendingSession) {
    throw new Error("Invalid or already consumed SIWE nonce");
  }

  if (!params.pendingSessionId || params.pendingSessionId !== pendingSession.id) {
    throw new Error("SIWE nonce was not issued to this browser");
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

  // Compare-and-swap: only one concurrent request can consume a given pending nonce.
  const consumed = await prisma.session.updateMany({
    where: {
      id: pendingSession.id,
      nonce: siweMessage.nonce,
      address: null,
      expiresAt: { gt: new Date() },
    },
    data: {
      address: checksumAddress,
      nonce: rotatedNonce,
      expiresAt,
    },
  });

  if (consumed.count !== 1) {
    throw new Error("SIWE nonce has already been consumed");
  }

  return {
    session: {
      id: pendingSession.id,
      address: checksumAddress,
      chainId: siweMessage.chainId,
      expiresAt,
    },
    token: signSessionToken(pendingSession.id),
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

async function deleteSessionRecord(sessionId: string): Promise<{
  authenticated: false;
  session: null;
  invalidated: true;
}> {
  await prisma.session.deleteMany({
    where: { id: sessionId },
  });
  return {
    authenticated: false,
    session: null,
    invalidated: true,
  };
}

export async function invalidateSessionByToken(
  token: string | undefined | null
): Promise<void> {
  const sessionId = verifySessionToken(token);
  if (!sessionId) {
    return;
  }

  await deleteSessionRecord(sessionId);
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
    return deleteSessionRecord(session.id);
  }

  let normalizedActive: `0x${string}`;
  try {
    normalizedActive = getAddress(params.activeAddress);
  } catch {
    return deleteSessionRecord(session.id);
  }

  if (normalizedActive !== getAddress(session.address)) {
    return deleteSessionRecord(session.id);
  }

  return {
    authenticated: true,
    session,
    invalidated: false,
  };
}

/** Reads one cookie from a raw `Cookie` header (Route Handlers receive the plain Request). */
export function parseCookieHeader(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }
    const name = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (name === cookieName) {
      try {
        return decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  }

  return null;
}
