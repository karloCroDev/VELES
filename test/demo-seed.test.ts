import { afterAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import { prisma } from "@/server/db";
import { haversineKm } from "@/server/matcher";
import { DEMO_ASSESSORS, DEMO_CLIENTS, cleanupDemoSeedData, seedDemoDataset } from "@/server/demo-seed";

const ISSUER_KEY = "0x" + "51".repeat(32);
const REGISTRY_KEY = "0x" + "62".repeat(32);
const ALL_CATEGORIES_MASK = 2 ** ASSET_CATEGORIES.length - 1;

describe("demo-seed dataset invariants", () => {
  it("defines 6 Assessors (ZG/ST/RI) and 2 Clients matching Wave 1 Zagreb race and Wave 2 Split vessel expansion", () => {
    expect(DEMO_ASSESSORS).toHaveLength(6);
    expect(DEMO_CLIENTS).toHaveLength(2);

    const encoder = new TextEncoder();
    for (const a of DEMO_ASSESSORS) {
      expect(encoder.encode(a.name).length).toBeLessThanOrEqual(31);
      expect(a.categories).toBeGreaterThanOrEqual(1);
      expect(a.categories).toBeLessThanOrEqual(ALL_CATEGORIES_MASK);
    }

    const [zagrebClient, splitClient] = DEMO_CLIENTS;
    expect(zagrebClient.category).toBe(0); // Osobni automobil
    expect(splitClient.category).toBe(8); // Jahta (Plovila)

    // Zagreb Wave 1 (<= 20 km) must have exactly 2 car-certified Assessors for the acceptance race.
    const zagrebWave1 = DEMO_ASSESSORS.filter(
      (a) =>
        (a.categories & (1 << zagrebClient.category)) !== 0 &&
        haversineKm(zagrebClient.latitude, zagrebClient.longitude, a.latitude, a.longitude) <= 20
    );
    expect(zagrebWave1).toHaveLength(2);

    // Split Wave 1 (<= 20 km) must have 0 eligible vessel Assessors (the Split city Assessor only covers vehicles).
    const splitCityAssessors = DEMO_ASSESSORS.filter(
      (a) => haversineKm(splitClient.latitude, splitClient.longitude, a.latitude, a.longitude) <= 20
    );
    expect(splitCityAssessors).toHaveLength(1);
    expect(splitCityAssessors[0].categories & (1 << splitClient.category)).toBe(0);

    // Split Wave 2 (> 20 km and <= 50 km) must include an eligible vessel Assessor.
    const splitWave2Vessel = DEMO_ASSESSORS.filter((a) => {
      const dist = haversineKm(splitClient.latitude, splitClient.longitude, a.latitude, a.longitude);
      return dist > 20 && dist <= 50 && (a.categories & (1 << splitClient.category)) !== 0;
    });
    expect(splitWave2Vessel).toHaveLength(1);

    // Rijeka Assessors (> 50 km from both ZG and ST) provide Wave 3 national coverage for both vehicles and vessels.
    const rijeka = DEMO_ASSESSORS.filter((a) => a.city === "RI");
    expect(rijeka).toHaveLength(2);
    for (const a of rijeka) {
      expect(haversineKm(zagrebClient.latitude, zagrebClient.longitude, a.latitude, a.longitude)).toBeGreaterThan(50);
      expect(haversineKm(splitClient.latitude, splitClient.longitude, a.latitude, a.longitude)).toBeGreaterThan(50);
    }
    expect(rijeka.some((a) => (a.categories & (1 << zagrebClient.category)) !== 0)).toBe(true);
    expect(rijeka.some((a) => (a.categories & (1 << splitClient.category)) !== 0)).toBe(true);
  });
});

describe("seedDemoDataset (PostgreSQL idempotency)", () => {
  const assessorAccounts = DEMO_ASSESSORS.map(() => privateKeyToAccount(generatePrivateKey()));
  const clientAccounts = DEMO_CLIENTS.map(() => privateKeyToAccount(generatePrivateKey()));
  const superAdmin = privateKeyToAccount(generatePrivateKey());

  afterAll(async () => {
    await cleanupDemoSeedData({
      assessorAddresses: assessorAccounts.map((a) => a.address),
      clientAddresses: clientAccounts.map((c) => c.address),
    });
  });

  it("idempotently seeds 6 approved Assessors and 2 Registry OwnershipCredentials without duplicates", async () => {
    const first = await seedDemoDataset({
      assessorAddresses: assessorAccounts.map((a) => a.address),
      clientAddresses: clientAccounts.map((c) => c.address),
      superAdminAddress: superAdmin.address,
      issuerPrivateKey: ISSUER_KEY,
      registryPrivateKey: REGISTRY_KEY,
    });

    expect(first.assessors).toHaveLength(6);
    expect(first.clients).toHaveLength(2);
    for (const a of first.assessors) {
      expect(a.credential.signature.s).toMatch(/^\d+$/);
      expect(a.credential.assessorSecret).toMatch(/^\d+$/);
    }
    for (const c of first.clients) {
      expect(c.credential.signature.s).toMatch(/^\d+$/);
      expect(c.credential.clientAddress).toBe(c.walletAddress);
    }

    // Re-running with identical wallets must succeed and keep exact row counts.
    const second = await seedDemoDataset({
      assessorAddresses: assessorAccounts.map((a) => a.address),
      clientAddresses: clientAccounts.map((c) => c.address),
      superAdminAddress: superAdmin.address,
      issuerPrivateKey: ISSUER_KEY,
      registryPrivateKey: REGISTRY_KEY,
    });

    expect(second.assessors).toHaveLength(6);
    expect(second.clients).toHaveLength(2);
    expect(second.assessors.map((a) => a.credential.assessorCommitment)).toEqual(
      first.assessors.map((a) => a.credential.assessorCommitment)
    );
    expect(second.clients.map((c) => c.credentialId)).toEqual(first.clients.map((c) => c.credentialId));

    const assessorRows = await prisma.assessor.findMany({
      where: { walletAddress: { in: assessorAccounts.map((a) => a.address) } },
    });
    const appRows = await prisma.assessorApplication.findMany({
      where: { walletAddress: { in: assessorAccounts.map((a) => a.address) } },
    });
    const credRows = await prisma.ownershipCredential.findMany({
      where: { clientAddress: { in: clientAccounts.map((c) => c.address) } },
    });

    expect(assessorRows).toHaveLength(6);
    expect(appRows).toHaveLength(6);
    expect(credRows).toHaveLength(2);
  });
});
