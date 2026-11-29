import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toHex } from "viem";
import { getIssuerPublicKey } from "@/server/issuer-eddsa";
import { getRegistryPublicKey } from "@/server/registry-eddsa";

const SUPER_ADMIN_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" as const;
const STRANGER_ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const ISSUER_PRIV = "0x" + "11".repeat(32);
const REGISTRY_PRIV = "0x" + "22".repeat(32);

const mockSessionToken = vi.fn<() => Promise<string | null>>();
const mockGetSessionFromToken = vi.fn();
const mockHasSuperAdminRole = vi.fn<(address: `0x${string}`, contract?: "JobMarket" | "AssessorRegistry") => Promise<boolean>>();

vi.mock("@/server/siwe-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/siwe-session")>();
  return {
    ...actual,
    sessionToken: () => mockSessionToken(),
    getSessionFromToken: (token: string | null | undefined) => mockGetSessionFromToken(token),
    requireAuthSession: async (token: string | null | undefined) => {
      const session = await mockGetSessionFromToken(token);
      if (!session) throw new actual.AuthUnauthorizedError();
      return session;
    },
  };
});

vi.mock("@/server/chain", () => ({
  hasSuperAdminRole: (address: `0x${string}`, contract?: "JobMarket" | "AssessorRegistry") =>
    mockHasSuperAdminRole(address, contract),
}));

import { getServerEddsaKeysAction } from "@/server/actions/admin-settings";

describe("getServerEddsaKeysAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_PRIV);
    vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", REGISTRY_PRIV);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 401 when there is no valid SIWE session", async () => {
    mockSessionToken.mockResolvedValue(null);
    mockGetSessionFromToken.mockResolvedValue(null);

    const result = await getServerEddsaKeysAction();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(401);
    }
    expect(mockHasSuperAdminRole).not.toHaveBeenCalled();
  });

  it("returns 403 when the authenticated wallet lacks SUPER_ADMIN on both contracts", async () => {
    mockSessionToken.mockResolvedValue("valid-token");
    mockGetSessionFromToken.mockResolvedValue({
      id: "sess-1",
      address: STRANGER_ADDRESS,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    mockHasSuperAdminRole.mockResolvedValue(false);

    const result = await getServerEddsaKeysAction();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(403);
    }
    expect(mockHasSuperAdminRole).toHaveBeenCalledWith(STRANGER_ADDRESS, "JobMarket");
    expect(mockHasSuperAdminRole).toHaveBeenCalledWith(STRANGER_ADDRESS, "AssessorRegistry");
  });

  it("returns derived Issuer and Registry public keys (decimal + 32-byte hex) for a SUPER_ADMIN", async () => {
    mockSessionToken.mockResolvedValue("admin-token");
    mockGetSessionFromToken.mockResolvedValue({
      id: "sess-admin",
      address: SUPER_ADMIN_ADDRESS,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    mockHasSuperAdminRole.mockResolvedValue(true);

    const [expectedIssuer, expectedRegistry] = await Promise.all([
      getIssuerPublicKey(ISSUER_PRIV),
      getRegistryPublicKey(REGISTRY_PRIV),
    ]);

    const result = await getServerEddsaKeysAction();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.keys.issuer).toEqual({
        configured: true,
        ax: expectedIssuer.ax,
        ay: expectedIssuer.ay,
        axHex: toHex(BigInt(expectedIssuer.ax), { size: 32 }),
        ayHex: toHex(BigInt(expectedIssuer.ay), { size: 32 }),
        error: null,
      });
      expect(result.keys.registry).toEqual({
        configured: true,
        ax: expectedRegistry.ax,
        ay: expectedRegistry.ay,
        axHex: toHex(BigInt(expectedRegistry.ax), { size: 32 }),
        ayHex: toHex(BigInt(expectedRegistry.ay), { size: 32 }),
        error: null,
      });
    }
  });

  it("handles missing or invalid .env EdDSA private keys gracefully without crashing", async () => {
    vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", "");
    vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", "not-hex");

    mockSessionToken.mockResolvedValue("admin-token");
    mockGetSessionFromToken.mockResolvedValue({
      id: "sess-admin",
      address: SUPER_ADMIN_ADDRESS,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    mockHasSuperAdminRole.mockImplementation(async (_addr, contract) => contract === "AssessorRegistry");

    const result = await getServerEddsaKeysAction();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.keys.issuer.configured).toBe(false);
      expect(result.keys.issuer.ax).toBeNull();
      expect(result.keys.issuer.ay).toBeNull();
      expect(result.keys.issuer.axHex).toBeNull();
      expect(result.keys.issuer.ayHex).toBeNull();
      expect(result.keys.issuer.error).toContain("ISSUER_EDDSA_PRIVATE_KEY");

      expect(result.keys.registry.configured).toBe(false);
      expect(result.keys.registry.ax).toBeNull();
      expect(result.keys.registry.error).toContain("REGISTRY_EDDSA_PRIVATE_KEY");
    }
  });

  it("returns one configured key even when the other .env key is missing", async () => {
    vi.stubEnv("ISSUER_EDDSA_PRIVATE_KEY", ISSUER_PRIV);
    vi.stubEnv("REGISTRY_EDDSA_PRIVATE_KEY", "");

    mockSessionToken.mockResolvedValue("admin-token");
    mockGetSessionFromToken.mockResolvedValue({
      id: "sess-admin",
      address: SUPER_ADMIN_ADDRESS,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    mockHasSuperAdminRole.mockImplementation(async (_addr, contract) => contract === "JobMarket");

    const result = await getServerEddsaKeysAction();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.keys.issuer.configured).toBe(true);
      expect(result.keys.registry.configured).toBe(false);
    }
  });

  it("surfaces a 500 error if both on-chain role checks fail due to RPC error", async () => {
    mockSessionToken.mockResolvedValue("admin-token");
    mockGetSessionFromToken.mockResolvedValue({
      id: "sess-admin",
      address: SUPER_ADMIN_ADDRESS,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    mockHasSuperAdminRole.mockRejectedValue(new Error("RPC unreachable"));

    const result = await getServerEddsaKeysAction();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(500);
      expect(result.error).toContain("RPC unreachable");
    }
  });
});
