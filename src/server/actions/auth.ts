"use server";

import { cookies } from "next/headers";
import {
  type AuthenticatedSession,
  AuthUnauthorizedError,
  SESSION_COOKIE_NAME,
  createSiweNonceRecord,
  getSessionFromToken,
  invalidateSessionByToken,
  requireAuthSession,
  syncSessionWithWalletAddress,
  verifySiweAndCreateSession,
} from "@/server/siwe-session";

export type { AuthenticatedSession };

export async function createSiweNonceAction(): Promise<{
  nonce: string;
  expiresAt: string;
}> {
  const { nonce, expiresAt } = await createSiweNonceRecord();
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
  const { session, token } = await verifySiweAndCreateSession({
    message: input.message,
    signature: input.signature,
  });

  const cookieStore = await cookies();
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
