import { afterAll, describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress } from "viem";
import { prisma } from "@/server/db";
import {
  AuthUnauthorizedError,
  SESSION_COOKIE_NAME,
  buildSiweMessageParams,
  createSiweNonceRecord,
  getSessionFromToken,
  invalidateSessionByToken,
  requireAuthSession,
  signSessionToken,
  syncSessionWithWalletAddress,
  verifySessionToken,
  verifySiweAndCreateSession,
} from "@/server/siwe-session";
import { GET as getAuthSessionRoute } from "@/app/api/auth/session/route";

const TEST_ACCOUNT_A = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
);
const TEST_ACCOUNT_B = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
);

const createdSessionIds: string[] = [];

afterAll(async () => {
  if (createdSessionIds.length > 0) {
    await prisma.session.deleteMany({
      where: { id: { in: createdSessionIds } },
    });
  }
});

describe("SIWE Session Authentication", () => {
  describe("Slice 1: HMAC session token signing and constant-time verification", () => {
    it("signs a sessionId and verifies the valid token back to the original sessionId", () => {
      expect(SESSION_COOKIE_NAME).toBe("veles_session");
      const sessionId = "cm8testsession0001";
      const token = signSessionToken(sessionId, "test-secret-key");

      expect(token).toContain(`${sessionId}.`);
      expect(verifySessionToken(token, "test-secret-key")).toBe(sessionId);
    });

    it("rejects tampered HMAC signatures, tampered sessionIds, wrong secrets, and malformed tokens", () => {
      const sessionId = "cm8testsession0002";
      const token = signSessionToken(sessionId, "test-secret-key");
      const [idPart, hmacPart] = token.split(".");

      expect(
        verifySessionToken(`cm8other0002.${hmacPart}`, "test-secret-key")
      ).toBeNull();

      const flippedChar = hmacPart[0] === "a" ? "b" : "a";
      const tamperedHmac = `${flippedChar}${hmacPart.slice(1)}`;
      expect(
        verifySessionToken(`${idPart}.${tamperedHmac}`, "test-secret-key")
      ).toBeNull();

      expect(verifySessionToken(token, "wrong-secret-key")).toBeNull();
      expect(verifySessionToken(null, "test-secret-key")).toBeNull();
      expect(verifySessionToken(undefined, "test-secret-key")).toBeNull();
      expect(verifySessionToken("", "test-secret-key")).toBeNull();
      expect(verifySessionToken("no-dot-token", "test-secret-key")).toBeNull();
      expect(verifySessionToken(".onlyhmac", "test-secret-key")).toBeNull();
      expect(verifySessionToken("onlyid.", "test-secret-key")).toBeNull();
    });
  });

  describe("Slice 2: SIWE nonce creation, signature verification, and replay/mismatch protection", () => {
    it("creates a SIWE nonce stored in PostgreSQL Session and verifies a signed EIP-4361 message", async () => {
      const { nonce, sessionId, expiresAt } = await createSiweNonceRecord();
      createdSessionIds.push(sessionId);

      expect(nonce.length).toBeGreaterThanOrEqual(8);
      expect(expiresAt.getTime()).toBeGreaterThan(Date.now());

      const dbPending = await prisma.session.findUnique({
        where: { id: sessionId },
      });
      expect(dbPending).not.toBeNull();
      expect(dbPending?.nonce).toBe(nonce);
      expect(dbPending?.address).toBeNull();

      const { message } = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address.toLowerCase(),
        chainId: 31337,
        nonce,
      });

      const signature = await TEST_ACCOUNT_A.signMessage({ message });

      const result = await verifySiweAndCreateSession({
        message,
        signature,
      });

      expect(result.session.id).toBe(sessionId);
      expect(result.session.address).toBe(getAddress(TEST_ACCOUNT_A.address));
      expect(result.session.chainId).toBe(31337);
      expect(verifySessionToken(result.token)).toBe(sessionId);

      const dbVerified = await prisma.session.findUnique({
        where: { id: sessionId },
      });
      expect(dbVerified?.address).toBe(getAddress(TEST_ACCOUNT_A.address));
      expect(dbVerified?.nonce).not.toBe(nonce);
    });

    it("rejects nonce replay when attempting to verify a second time with the same nonce", async () => {
      const { nonce, sessionId } = await createSiweNonceRecord();
      createdSessionIds.push(sessionId);

      const { message } = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 11155111,
        nonce,
      });
      const signature = await TEST_ACCOUNT_A.signMessage({ message });

      await verifySiweAndCreateSession({ message, signature });

      await expect(
        verifySiweAndCreateSession({ message, signature })
      ).rejects.toThrow(/nonce/i);
    });

    it("rejects signature mismatch when message claiming address A is signed by private key B", async () => {
      const { nonce, sessionId } = await createSiweNonceRecord();
      createdSessionIds.push(sessionId);

      const { message } = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce,
      });
      const mismatchedSignature = await TEST_ACCOUNT_B.signMessage({ message });

      await expect(
        verifySiweAndCreateSession({
          message,
          signature: mismatchedSignature,
        })
      ).rejects.toThrow();
    });

    it("rejects unsupported chainIds outside Anvil (31337) and Sepolia (11155111)", async () => {
      const { nonce, sessionId } = await createSiweNonceRecord();
      createdSessionIds.push(sessionId);

      const { message } = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 1,
        nonce,
      });
      const signature = await TEST_ACCOUNT_A.signMessage({ message });

      await expect(
        verifySiweAndCreateSession({ message, signature })
      ).rejects.toThrow(/chain/i);
    });
  });

  describe("Slice 3: Session retrieval, 401 guard, expiration, and logout invalidation", () => {
    it("retrieves an authenticated session from a valid token and rejects tampered, unverified, or expired tokens with 401", async () => {
      const unverified = await createSiweNonceRecord();
      createdSessionIds.push(unverified.sessionId);
      const unverifiedToken = signSessionToken(unverified.sessionId);

      expect(await getSessionFromToken(unverifiedToken)).toBeNull();
      await expect(requireAuthSession(unverifiedToken)).rejects.toThrow(
        AuthUnauthorizedError
      );

      const { nonce, sessionId } = await createSiweNonceRecord();
      createdSessionIds.push(sessionId);
      const { message } = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce,
      });
      const signature = await TEST_ACCOUNT_A.signMessage({ message });
      const { token } = await verifySiweAndCreateSession({ message, signature });

      const activeSession = await requireAuthSession(token);
      expect(activeSession.id).toBe(sessionId);
      expect(activeSession.address).toBe(getAddress(TEST_ACCOUNT_A.address));
      expect(new Date(activeSession.expiresAt).getTime()).toBeGreaterThan(
        Date.now()
      );

      await expect(requireAuthSession(`${token}tampered`)).rejects.toMatchObject({
        status: 401,
        message: "Unauthorized: valid SIWE session required",
      });

      const expiredNonce = await createSiweNonceRecord();
      createdSessionIds.push(expiredNonce.sessionId);
      const expiredMsg = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce: expiredNonce.nonce,
      });
      const expiredSig = await TEST_ACCOUNT_A.signMessage({
        message: expiredMsg.message,
      });
      const { token: expiredToken } = await verifySiweAndCreateSession({
        message: expiredMsg.message,
        signature: expiredSig,
        sessionTtlMs: -5_000,
      });

      expect(await getSessionFromToken(expiredToken)).toBeNull();
      await expect(requireAuthSession(expiredToken)).rejects.toMatchObject({
        status: 401,
        message: "Unauthorized: valid SIWE session required",
      });

      await invalidateSessionByToken(token);
      expect(await getSessionFromToken(token)).toBeNull();
      const deletedRow = await prisma.session.findUnique({
        where: { id: sessionId },
      });
      expect(deletedRow).toBeNull();
    });
  });

  describe("Slice 4: Wallet-switch and wallet-disconnect session synchronization", () => {
    it("preserves the session when activeAddress matches and deletes it from PostgreSQL when the wallet switches or disconnects", async () => {
      const noSessionRes = await syncSessionWithWalletAddress({
        token: null,
        activeAddress: TEST_ACCOUNT_A.address,
      });
      expect(noSessionRes).toEqual({
        authenticated: false,
        session: null,
        invalidated: false,
      });

      const nonceA = await createSiweNonceRecord();
      createdSessionIds.push(nonceA.sessionId);
      const msgA = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce: nonceA.nonce,
      });
      const sigA = await TEST_ACCOUNT_A.signMessage({ message: msgA.message });
      const { token: tokenA } = await verifySiweAndCreateSession({
        message: msgA.message,
        signature: sigA,
      });

      const keptRes = await syncSessionWithWalletAddress({
        token: tokenA,
        activeAddress: TEST_ACCOUNT_A.address.toLowerCase(),
      });
      expect(keptRes.authenticated).toBe(true);
      expect(keptRes.invalidated).toBe(false);
      expect(keptRes.session?.address).toBe(getAddress(TEST_ACCOUNT_A.address));

      const switchedRes = await syncSessionWithWalletAddress({
        token: tokenA,
        activeAddress: TEST_ACCOUNT_B.address,
      });
      expect(switchedRes).toEqual({
        authenticated: false,
        session: null,
        invalidated: true,
      });
      expect(await getSessionFromToken(tokenA)).toBeNull();

      const nonceDisconnect = await createSiweNonceRecord();
      createdSessionIds.push(nonceDisconnect.sessionId);
      const msgDisconnect = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce: nonceDisconnect.nonce,
      });
      const sigDisconnect = await TEST_ACCOUNT_A.signMessage({
        message: msgDisconnect.message,
      });
      const { token: tokenDisconnect } = await verifySiweAndCreateSession({
        message: msgDisconnect.message,
        signature: sigDisconnect,
      });

      const disconnectedRes = await syncSessionWithWalletAddress({
        token: tokenDisconnect,
        activeAddress: null,
      });
      expect(disconnectedRes).toEqual({
        authenticated: false,
        session: null,
        invalidated: true,
      });
      expect(await getSessionFromToken(tokenDisconnect)).toBeNull();
    });
  });

  describe("Slice 5: GET /api/auth/session Route Handler", () => {
    it("returns HTTP 200 with authenticated session when valid veles_session cookie is provided, and HTTP 401 when missing, tampered, or expired", async () => {
      const { nonce, sessionId } = await createSiweNonceRecord();
      createdSessionIds.push(sessionId);
      const { message } = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce,
      });
      const signature = await TEST_ACCOUNT_A.signMessage({ message });
      const { token } = await verifySiweAndCreateSession({ message, signature });

      // Valid Cookie header -> 200
      const okResponse = await getAuthSessionRoute(
        new Request("http://localhost:3000/api/auth/session", {
          headers: {
            cookie: `theme=warm; ${SESSION_COOKIE_NAME}=${token}`,
          },
        })
      );
      expect(okResponse.status).toBe(200);
      const okJson = await okResponse.json();
      expect(okJson).toMatchObject({
        authenticated: true,
        session: {
          id: sessionId,
          address: getAddress(TEST_ACCOUNT_A.address),
        },
      });

      // Missing cookie -> 401
      const missingResponse = await getAuthSessionRoute(
        new Request("http://localhost:3000/api/auth/session")
      );
      expect(missingResponse.status).toBe(401);
      expect(await missingResponse.json()).toEqual({
        authenticated: false,
        error: "Unauthorized: valid SIWE session required",
      });

      // Tampered cookie -> 401
      const tamperedResponse = await getAuthSessionRoute(
        new Request("http://localhost:3000/api/auth/session", {
          headers: {
            cookie: `${SESSION_COOKIE_NAME}=${token}tampered`,
          },
        })
      );
      expect(tamperedResponse.status).toBe(401);
      expect(await tamperedResponse.json()).toEqual({
        authenticated: false,
        error: "Unauthorized: valid SIWE session required",
      });

      // Expired session cookie -> 401
      const expNonce = await createSiweNonceRecord();
      createdSessionIds.push(expNonce.sessionId);
      const expMsg = buildSiweMessageParams({
        address: TEST_ACCOUNT_A.address,
        chainId: 31337,
        nonce: expNonce.nonce,
      });
      const expSig = await TEST_ACCOUNT_A.signMessage({
        message: expMsg.message,
      });
      const { token: expToken } = await verifySiweAndCreateSession({
        message: expMsg.message,
        signature: expSig,
        sessionTtlMs: -1_000,
      });

      const expiredResponse = await getAuthSessionRoute(
        new Request("http://localhost:3000/api/auth/session", {
          headers: {
            cookie: `${SESSION_COOKIE_NAME}=${expToken}`,
          },
        })
      );
      expect(expiredResponse.status).toBe(401);
    });
  });
});
