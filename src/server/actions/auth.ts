"use server";

import { cookies, headers } from "next/headers";
import {
  type AuthenticatedSession,
  AuthUnauthorizedError,
  SESSION_COOKIE_NAME,
  SIWE_NONCE_COOKIE_NAME,
  SIWE_NONCE_TTL_MS,
  createSiweNonceRecord,
  getSessionFromToken,
  invalidateSessionByToken,
  requireAuthSession,
  signSessionToken,
  syncSessionWithWalletAddress,
  verifySessionToken,
  verifySiweAndCreateSession,
} from "@/server/siwe-session";
import { getViewerRoles, type ViewerRoles } from "@/server/viewer";

export type { AuthenticatedSession };

/**
 * Host the SIWE message must be bound to. Request headers (`Host`, `X-Forwarded-Host`) can be forged
 * by a server-side caller, so production requires an explicit `SIWE_DOMAIN`; development falls back
 * to the request host for convenience.
 */
async function getExpectedSiweDomain(): Promise<string> {
  const configured = process.env.SIWE_DOMAIN?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SIWE_DOMAIN must be set in production");
  }
  const host = (await headers()).get("host");
  if (!host) {
    throw new Error("Cannot determine request host for SIWE domain check");
  }
  return host;
}

export async function createSiweNonceAction(): Promise<{
  nonce: string;
  expiresAt: string;
}> {
  const { nonce, sessionId, expiresAt } = await createSiweNonceRecord();

  const cookieStore = await cookies();
  cookieStore.set(SIWE_NONCE_COOKIE_NAME, signSessionToken(sessionId), {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: Math.floor(SIWE_NONCE_TTL_MS / 1000),
  });

  return {
    nonce,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function verifySiweAction(input: {
  message: string;
  signature: string;
}): Promise<{
  ok: true;
  session: AuthenticatedSession;
}> {
  const cookieStore = await cookies();
  const pendingSessionId = verifySessionToken(
    cookieStore.get(SIWE_NONCE_COOKIE_NAME)?.value
  );

  const { session, token } = await verifySiweAndCreateSession({
    message: input.message,
    signature: input.signature,
    expectedDomain: await getExpectedSiweDomain(),
    pendingSessionId,
  });

  cookieStore.delete(SIWE_NONCE_COOKIE_NAME);
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    expires: session.expiresAt,
  });

  return {
    ok: true,
    session: {
      id: session.id,
      address: session.address,
      expiresAt: session.expiresAt.toISOString(),
    },
  };
}

export async function getSessionAction(): Promise<{
  authenticated: boolean;
  session: AuthenticatedSession | null;
}> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  const session = await getSessionFromToken(token);

  return {
    authenticated: session !== null,
    session,
  };
}

export async function logoutAction(): Promise<{ ok: true }> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;

  await invalidateSessionByToken(token);
  cookieStore.delete(SESSION_COOKIE_NAME);

  return { ok: true };
}

export async function syncWalletAddressAction(input: {
  activeAddress: string | null;
}): Promise<{
  authenticated: boolean;
  session: AuthenticatedSession | null;
  invalidated: boolean;
}> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;

  const result = await syncSessionWithWalletAddress({
    token,
    activeAddress: input.activeAddress,
  });

  if (result.invalidated) {
    cookieStore.delete(SESSION_COOKIE_NAME);
  }

  return result;
}

export async function requireSessionAction(): Promise<
  | { ok: true; session: AuthenticatedSession }
  | { ok: false; status: 401; error: string }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;

  try {
    const session = await requireAuthSession(token);
    return {
      ok: true,
      session,
    };
  } catch (err) {
    return {
      ok: false,
      status: 401,
      error:
        err instanceof AuthUnauthorizedError
          ? err.message
          : "Unauthorized: valid SIWE session required",
    };
  }
}

/** Roles of the signed-in wallet, for client-side routing hints (never for authorization). */
export async function getViewerRolesAction(): Promise<ViewerRoles> {
  const cookieStore = await cookies();
  return getViewerRoles(cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null);
}
