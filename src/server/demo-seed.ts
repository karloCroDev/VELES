import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getAddress,
  keccak256,
  toHex,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import {
  assessorCommitment,
  hashLicence,
  proveAssessorCredential,
  type AssessorCredentialData,
} from "@/lib/assessor-credential";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { mockEurcAbi } from "@/lib/meurc";
import {
  SNARK_SCALAR_FIELD,
  hashAssetIdentifier,
  type OwnershipCredentialData,
} from "@/lib/ownership-credential";
import { prisma } from "@/server/db";
import { signAssessorCredential } from "@/server/issuer-eddsa";
import { signOwnershipCredential } from "@/server/registry-eddsa";

/** Default Anvil #0..#9 deterministic private keys (local dev / demo only — never use on mainnet). */
export const DEMO_SUPER_ADMIN_KEY: Hex =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
export const DEMO_MATCHER_KEY: Hex =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

/** Demo on-chain lifecycle parameters (seconds) and platform fee (10%). */
export const DEMO_PLATFORM_PARAMS = {
  waveWindow: 60,
  acceptWindow: 300,
  reportWindow: 180,
  autoReleaseWindow: 120,
  feeBps: 1000,
} as const;

export interface DemoAssessorProfile {
  id: string;
  city: "ZG" | "ST" | "RI";
  name: string;
  email: string;
  phone: string;
  baseLocation: string;
  latitude: number;
  longitude: number;
  categories: number;
  licenceNumber: string;
  defaultAnvilPrivateKey: Hex;
}

export interface DemoClientProfile {
  id: string;
  city: "ZG" | "ST";
  label: string;
  category: number;
  assetIdentifier: string;
  criteria: string;
  location: string;
  latitude: number;
  longitude: number;
  publicSummary: string;
  detailedDescription: string;
  defaultAnvilPrivateKey: Hex;
}

const bit = (index: number) => 1 << index;

/**
 * 6 demo Assessors across Zagreb (ZG), Split (ST), and Rijeka (RI):
 * - zg-1, zg-2: <= 20 km from Zagreb center, certified for bit 0 (Osobni automobil) → Wave 1 race.
 * - st-1: <= 20 km from Split center, certified ONLY for vehicles (no vessel bits) → Wave 1 empty for Split vessel.
 * - st-2: ~37 km from Split (Rogoznica, > 20 km & <= 50 km), certified for vessels (bits 7–10) → Wave 2 expansion.
 * - ri-1, ri-2: Rijeka (> 50 km from both ZG and ST), mixed vehicles + vessels → Wave 3 national coverage.
 */
export const DEMO_ASSESSORS: readonly DemoAssessorProfile[] = [
  {
    id: "zg-1",
    city: "ZG",
    name: "Ivan Horvat",
    email: "ivan.horvat@demo.veles.hr",
    phone: "+385 91 201 0101",
    baseLocation: "Savska cesta 66, Zagreb",
    latitude: 45.7995,
    longitude: 15.9631,
    categories: bit(0) | bit(1) | bit(2),
    licenceNumber: "HR-PROC-ZG-2026-001",
    defaultAnvilPrivateKey: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a", // Anvil #4
  },
  {
    id: "zg-2",
    city: "ZG",
    name: "Maja Kovač",
    email: "maja.kovac@demo.veles.hr",
    phone: "+385 91 202 0102",
    baseLocation: "Zagrebačka ulica 12, Velika Gorica",
    latitude: 45.7125,
    longitude: 16.0758,
    categories: bit(0) | bit(3) | bit(4),
    licenceNumber: "HR-PROC-ZG-2026-002",
    defaultAnvilPrivateKey: "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba", // Anvil #5
  },
  {
    id: "st-1",
    city: "ST",
    name: "Marko Babić",
    email: "marko.babic@demo.veles.hr",
    phone: "+385 91 301 0201",
    baseLocation: "Poljička cesta 35, Split",
    latitude: 43.5081,
    longitude: 16.4585,
    categories: bit(0) | bit(1) | bit(2),
    licenceNumber: "HR-PROC-ST-2026-003",
    defaultAnvilPrivateKey: "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e", // Anvil #6
  },
  {
    id: "st-2",
    city: "ST",
    name: "Petra Radić",
    email: "petra.radic@demo.veles.hr",
    phone: "+385 91 302 0202",
    baseLocation: "Obala kneza Domagoja 1, Rogoznica",
    latitude: 43.5247,
    longitude: 15.9686,
    categories: bit(7) | bit(8) | bit(9) | bit(10),
    licenceNumber: "HR-PROC-ST-2026-004",
    defaultAnvilPrivateKey: "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356", // Anvil #7
  },
  {
    id: "ri-1",
    city: "RI",
    name: "Luka Novak",
    email: "luka.novak@demo.veles.hr",
    phone: "+385 91 401 0301",
    baseLocation: "Riva 14, Rijeka",
    latitude: 45.3271,
    longitude: 14.4422,
    categories: bit(0) | bit(2) | bit(7) | bit(8),
    licenceNumber: "HR-PROC-RI-2026-005",
    defaultAnvilPrivateKey: "0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97", // Anvil #8
  },
  {
    id: "ri-2",
    city: "RI",
    name: "Ana Jurić",
    email: "ana.juric@demo.veles.hr",
    phone: "+385 91 402 0302",
    baseLocation: "Vukovarska 42, Rijeka",
    latitude: 45.3375,
    longitude: 14.4265,
    categories: bit(1) | bit(5) | bit(6) | bit(11) | bit(12),
    licenceNumber: "HR-PROC-RI-2026-006",
    defaultAnvilPrivateKey: "0x2a871d0798f97d79848a01bc649387823ac40c7f57f1b8f5a60b0f1b61d14b06", // Anvil #9
  },
] as const;

/**
 * 2 demo Clients:
 * - zagreb-car: Osobni automobil (bit 0) in Zagreb → main 5-minute demo flow (Wave 1 race).
 * - split-vessel: Jahta (bit 8) in Split → bonus Wave 2 (50 km) expansion flow.
 */
export const DEMO_CLIENTS: readonly DemoClientProfile[] = [
  {
    id: "zagreb-car",
    city: "ZG",
    label: "Klijent 1 (Zagreb — Osobni automobil)",
    category: 0,
    assetIdentifier: "WVWZZZ1JZXW000101",
    criteria: "M1 · 110 kW · ZG-1010-VL",
    location: "Ilica 242, Zagreb",
    latitude: 45.8128,
    longitude: 15.9452,
    publicSummary: "Oštećenje prednjeg branika i lijevog fara na raskrižju",
    detailedDescription:
      "Sudar pri manjoj brzini na raskrižju Ilice i Svetog Duha. Napuknut prednji branik, razbijen lijevi LED far i ogrebotina na lijevom blatobranu.",
    defaultAnvilPrivateKey: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a", // Anvil #2
  },
  {
    id: "split-vessel",
    city: "ST",
    label: "Klijent 2 (Split — Jahta)",
    category: 8,
    assetIdentifier: "HR-ST-8842-Y",
    criteria: "Jahta · 16,4 m · ST-8842",
    location: "Obala kneza Branimira 16, Split",
    latitude: 43.5026,
    longitude: 16.4309,
    publicSummary: "Oštećenje trupa i krmene platforme pri pristajanju u marini",
    detailedDescription:
      "Kontakt s betonskim gatom pri bočnom vjetru u ACI marini Split. Oštećen gelcoat na desnom boku trupa (cca 80 cm) i iskrivljena inox ograda na krmi.",
    defaultAnvilPrivateKey: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6", // Anvil #3
  },
] as const;

export interface DemoOnChainOptions {
  publicClient: PublicClient;
  assessorRegistryAddress: `0x${string}`;
  /** Returns a wallet client for the given account (Assessor self-registration or Client mEURC mint/faucet). */
  walletFor: (account: PrivateKeyAccount) => WalletClient;
  /** Accounts for the 6 Assessors (required when registering on-chain). */
  assessorAccounts: readonly PrivateKeyAccount[];
  /** Optional accounts for the 2 Clients (used if minting/fauceting mEURC). */
  clientAccounts?: readonly PrivateKeyAccount[];
  mockEurcAddress?: `0x${string}`;
  /** Target mEURC balance in base units (default 1_000_000_000n = 1000 mEURC). */
  targetMeurcBalance?: bigint;
  /** Paths to `assessorCredential.wasm` and `assessorCredential.zkey`. */
  assessorArtifacts?: { wasm: string; zkey: string };
}

export interface SeedDemoOptions {
  /** Override the 6 Assessor wallet addresses (defaults to Anvil #4..#9). */
  assessorAddresses?: readonly `0x${string}`[];
  /** Override the 2 Client wallet addresses (defaults to Anvil #2..#3). */
  clientAddresses?: readonly `0x${string}`[];
  /** Super Admin address recorded in `AssessorApplication.reviewedBy` (defaults to Anvil #0). */
  superAdminAddress?: `0x${string}`;
  issuerPrivateKey?: string;
  registryPrivateKey?: string;
  /** Credential lifetime in seconds (default 365 days). */
  expirySeconds?: number;
  /** Optional on-chain registration & mEURC funding. */
  onChain?: DemoOnChainOptions;
  /** Optional directory where JSON credential backups are written. */
  backupDir?: string;
}

export interface SeededAssessorResult {
  profile: DemoAssessorProfile;
  walletAddress: `0x${string}`;
  credential: AssessorCredentialData;
  registrationTxHash: Hex | null;
  activeOnChain: boolean;
}

export interface SeededClientResult {
  profile: DemoClientProfile;
  walletAddress: `0x${string}`;
  credentialId: string;
  credential: OwnershipCredentialData;
  meurcBalance: bigint | null;
}

export interface SeedDemoResult {
  assessors: SeededAssessorResult[];
  clients: SeededClientResult[];
}

const ONE_YEAR_SECONDS = 365 * 24 * 3600;
const DEFAULT_TARGET_MEURC = 1_000_000_000n;
const PLACEHOLDER_LICENCE_KEY = "A".repeat(43) + "=";

/** Deterministic field-element secret per wallet so repeated seed runs keep the same commitmentHash. */
function deterministicAssessorSecret(walletAddress: `0x${string}`): string {
  const hash = BigInt(keccak256(toHex(`veles-demo-assessor-secret:${walletAddress.toLowerCase()}`)));
  const field = hash % SNARK_SCALAR_FIELD;
  return (field === 0n ? 1n : field).toString();
}

/**
 * Idempotently seeds the 6 demo Assessors (ZG, ST, RI) and 2 demo Clients into PostgreSQL,
 * optionally registering Assessors on-chain via real Groth16 proofs, funding Clients with mEURC,
 * and writing JSON credential backups for live demos.
 */
export async function seedDemoDataset(options: SeedDemoOptions = {}): Promise<SeedDemoResult> {
  const assessorAddresses = (
    options.assessorAddresses ??
    DEMO_ASSESSORS.map((a) => privateKeyToAccount(a.defaultAnvilPrivateKey).address)
  ).map((a) => getAddress(a));
  const clientAddresses = (
    options.clientAddresses ??
    DEMO_CLIENTS.map((c) => privateKeyToAccount(c.defaultAnvilPrivateKey).address)
  ).map((a) => getAddress(a));

  if (assessorAddresses.length !== DEMO_ASSESSORS.length) {
    throw new Error(`Expected ${DEMO_ASSESSORS.length} Assessor addresses, got ${assessorAddresses.length}`);
  }
  if (clientAddresses.length !== DEMO_CLIENTS.length) {
    throw new Error(`Expected ${DEMO_CLIENTS.length} Client addresses, got ${clientAddresses.length}`);
  }

  const superAdminAddress = getAddress(
    options.superAdminAddress ?? privateKeyToAccount(DEMO_SUPER_ADMIN_KEY).address
  );
  const nowSec = Math.floor(Date.now() / 1000);
  const expiry = nowSec + (options.expirySeconds ?? ONE_YEAR_SECONDS);

  const assessorArtifacts = options.onChain?.assessorArtifacts ?? {
    wasm: path.resolve("public/circuits/assessorCredential.wasm"),
    zkey: path.resolve("public/circuits/assessorCredential.zkey"),
  };

  if (options.backupDir) {
    await mkdir(options.backupDir, { recursive: true });
  }

  const assessors: SeededAssessorResult[] = [];
  for (let i = 0; i < DEMO_ASSESSORS.length; i += 1) {
    const profile = DEMO_ASSESSORS[i];
    const walletAddress = assessorAddresses[i];
    const assessorSecret = deterministicAssessorSecret(walletAddress);
    const commitment = await assessorCommitment(assessorSecret);
    const licenceHash = await hashLicence(profile.licenceNumber);

    const issued = await signAssessorCredential(
      {
        name: profile.name,
        categories: profile.categories,
        expiry,
        licenceHash,
        assessorCommitment: commitment,
      },
      options.issuerPrivateKey
    );
    const credential: AssessorCredentialData = { ...issued, assessorSecret };

    const existingApp = await prisma.assessorApplication.findFirst({
      where: { walletAddress, status: "APPROVED" },
      orderBy: { createdAt: "desc" },
    });

    if (existingApp) {
      await prisma.assessorApplication.update({
        where: { id: existingApp.id },
        data: {
          name: profile.name,
          email: profile.email,
          phone: profile.phone,
          baseLocation: profile.baseLocation,
          latitude: profile.latitude,
          longitude: profile.longitude,
          categories: profile.categories,
          licenceNumber: profile.licenceNumber,
          assessorCommitment: commitment,
          credential: { ...issued },
          reviewedBy: superAdminAddress,
          reviewedAt: new Date(),
        },
      });
    } else {
      await prisma.assessorApplication.create({
        data: {
          walletAddress,
          name: profile.name,
          email: profile.email,
          phone: profile.phone,
          baseLocation: profile.baseLocation,
          latitude: profile.latitude,
          longitude: profile.longitude,
          categories: profile.categories,
          licenceNumber: profile.licenceNumber,
          licenceCid: `bafydemolicence${profile.id.replace(/[^a-z0-9]/g, "")}`,
          licenceKey: PLACEHOLDER_LICENCE_KEY,
          assessorCommitment: commitment,
          status: "APPROVED",
          credential: { ...issued },
          reviewedBy: superAdminAddress,
          reviewedAt: new Date(),
        },
      });
    }

    let registrationTxHash: Hex | null = null;
    let activeOnChain = false;

    if (options.onChain) {
      const { publicClient, assessorRegistryAddress, walletFor, assessorAccounts } = options.onChain;
      const account = assessorAccounts[i];
      if (!account || getAddress(account.address) !== walletAddress) {
        throw new Error(`Missing matching PrivateKeyAccount for demo Assessor ${profile.id}`);
      }
      const record = await publicClient.readContract({
        address: assessorRegistryAddress,
        abi: assessorRegistryAbi,
        functionName: "getAssessor",
        args: [walletAddress],
      });
      if (record.active) {
        activeOnChain = true;
      } else {
        const { timestamp } = await publicClient.getBlock();
        const proof = await proveAssessorCredential(
          credential,
          walletAddress,
          Number(timestamp),
          assessorArtifacts
        );
        const wallet = walletFor(account);
        const hash = await wallet.writeContract({
          address: assessorRegistryAddress,
          abi: assessorRegistryAbi,
          functionName: "register",
          args: [
            {
              nullifier: BigInt(proof.nullifier),
              name: BigInt(proof.publicSignals[3]),
              categories: BigInt(profile.categories),
              expiry: BigInt(issued.expiry),
              timestamp,
              ...proof.calldata,
            },
          ],
          account,
          chain: wallet.chain ?? null,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") {
          throw new Error(`AssessorRegistry.register reverted for ${profile.id} (${walletAddress})`);
        }
        registrationTxHash = hash;
        activeOnChain = true;
      }
    }

    const existingAssessor = await prisma.assessor.findUnique({ where: { walletAddress } });
    await prisma.assessor.upsert({
      where: { walletAddress },
      update: {
        commitmentHash: commitment,
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
        baseLocation: profile.baseLocation,
        latitude: profile.latitude,
        longitude: profile.longitude,
        categories: profile.categories,
        active: activeOnChain || existingAssessor?.active || false,
        registrationTxHash: registrationTxHash ?? existingAssessor?.registrationTxHash ?? null,
        registeredAt: activeOnChain
          ? (existingAssessor?.registeredAt ?? new Date())
          : (existingAssessor?.registeredAt ?? null),
      },
      create: {
        walletAddress,
        commitmentHash: commitment,
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
        baseLocation: profile.baseLocation,
        latitude: profile.latitude,
        longitude: profile.longitude,
        categories: profile.categories,
        active: activeOnChain,
        registrationTxHash,
        registeredAt: activeOnChain ? new Date() : null,
      },
    });

    if (options.backupDir) {
      await writeFile(
        path.join(options.backupDir, `assessor-${profile.id}.json`),
        `${JSON.stringify(credential, null, 2)}\n`,
        "utf8"
      );
    }

    assessors.push({
      profile,
      walletAddress,
      credential,
      registrationTxHash,
      activeOnChain,
    });
  }

  const clients: SeededClientResult[] = [];
  for (let i = 0; i < DEMO_CLIENTS.length; i += 1) {
    const profile = DEMO_CLIENTS[i];
    const walletAddress = clientAddresses[i];

    const existingCred = await prisma.ownershipCredential.findFirst({
      where: {
        clientAddress: walletAddress,
        category: profile.category,
        criteria: profile.criteria,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    let credentialId: string;
    let credential: OwnershipCredentialData;

    if (existingCred) {
      credentialId = existingCred.id;
      credential = existingCred.data as unknown as OwnershipCredentialData;
    } else {
      const vinHash = await hashAssetIdentifier(profile.assetIdentifier);
      credential = await signOwnershipCredential(
        {
          clientAddress: walletAddress,
          category: profile.category,
          vinHash,
          expiry,
        },
        options.registryPrivateKey
      );
      const created = await prisma.ownershipCredential.create({
        data: {
          clientAddress: walletAddress,
          category: profile.category,
          expiresAt: new Date(credential.expiry * 1000),
          criteria: profile.criteria,
          data: { ...credential },
        },
      });
      credentialId = created.id;
    }

    let meurcBalance: bigint | null = null;
    if (options.onChain?.mockEurcAddress && options.onChain.clientAccounts?.[i]) {
      const { publicClient, mockEurcAddress, walletFor, clientAccounts, targetMeurcBalance } =
        options.onChain;
      const account = clientAccounts[i];
      const target = targetMeurcBalance ?? DEFAULT_TARGET_MEURC;
      meurcBalance = await publicClient.readContract({
        address: mockEurcAddress,
        abi: mockEurcAbi,
        functionName: "balanceOf",
        args: [walletAddress],
      });
      if (meurcBalance < target) {
        const wallet = walletFor(account);
        const hash = await wallet.writeContract({
          address: mockEurcAddress,
          abi: mockEurcAbi,
          functionName: "mint",
          args: [walletAddress, target - meurcBalance],
          account,
          chain: wallet.chain ?? null,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") {
          throw new Error(`MockEURC.mint reverted for ${profile.id} (${walletAddress})`);
        }
        meurcBalance = await publicClient.readContract({
          address: mockEurcAddress,
          abi: mockEurcAbi,
          functionName: "balanceOf",
          args: [walletAddress],
        });
      }
    }

    if (options.backupDir) {
      await writeFile(
        path.join(options.backupDir, `client-${profile.id}.json`),
        `${JSON.stringify(credential, null, 2)}\n`,
        "utf8"
      );
    }

    clients.push({
      profile,
      walletAddress,
      credentialId,
      credential,
      meurcBalance,
    });
  }

  return { assessors, clients };
}

/** Removes all database records associated with the given demo Assessor and Client addresses. */
export async function cleanupDemoSeedData(params: {
  assessorAddresses: readonly `0x${string}`[];
  clientAddresses: readonly `0x${string}`[];
}): Promise<void> {
  const assessors = params.assessorAddresses.map((a) => getAddress(a));
  const clients = params.clientAddresses.map((a) => getAddress(a));

  if (assessors.length) {
    await prisma.jobInvite.deleteMany({ where: { assessorAddress: { in: assessors } } });
  }
  if (clients.length) {
    const jobs = await prisma.job.findMany({
      where: { clientAddress: { in: clients } },
      select: { onChainJobId: true },
    });
    const jobIds = jobs.map((j) => j.onChainJobId);
    if (jobIds.length) {
      await prisma.jobInvite.deleteMany({ where: { onChainJobId: { in: jobIds } } });
      await prisma.jobWave.deleteMany({ where: { onChainJobId: { in: jobIds } } });
      await prisma.job.deleteMany({ where: { onChainJobId: { in: jobIds } } });
    }
    await prisma.ownershipCredential.deleteMany({ where: { clientAddress: { in: clients } } });
  }
  if (assessors.length) {
    await prisma.assessorApplication.deleteMany({ where: { walletAddress: { in: assessors } } });
    await prisma.assessor.deleteMany({ where: { walletAddress: { in: assessors } } });
  }
}

/** Closes the shared Prisma connection pool after CLI demo seeding finishes. */
export async function disconnectDemoDb(): Promise<void> {
  await prisma.$disconnect();
}
