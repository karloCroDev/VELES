/**
 * Typed demo fixtures for the Super Admin screens, matching the Figma content.
 * Replace with Server Actions / Prisma queries once the admin APIs exist.
 */
import { ASSET_CATEGORIES } from "@/components/domain";
import { meurc, type CriterionKind, type RegistryCategory, type WindowValues } from "./logic";

/* ------------------------------------------------------------------ Disputes */

export interface DisputeStatement {
  party: "client" | "assessor";
  author: string;
  text: string;
}

export interface DisputeDocument {
  name: string;
  meta: string;
  txHash: string;
}

export interface DisputedJob {
  jobId: number;
  categoryLabel: string;
  location: string;
  escrow: bigint;
  openedAt: string;
  statements: DisputeStatement[];
  documents: DisputeDocument[];
  /** Initial assessor share proposed in the decision card. */
  proposedAssessorPercent: number;
}

export const DISPUTED_JOB: DisputedJob = {
  jobId: 1039,
  categoryLabel: "Brodica",
  location: "Split",
  escrow: meurc(300),
  openedAt: "27. 11. 2026. u 16:20",
  statements: [
    {
      party: "client",
      author: "Klijent · 0x9c11…7b20",
      text: "Izvještaj ne navodi oštećenje propelera koje je vidljivo na slikama 3 i 4. Tražim povrat dijela iznosa.",
    },
    {
      party: "assessor",
      author: "Procjenitelj · Ante Perić",
      text: "Propeler nije bio dostupan za pregled jer je plovilo bilo u moru. To je navedeno u napomeni na strani 2.",
    },
  ],
  documents: [
    {
      name: "Opis_i_slike_1039.zip",
      meta: "6 slika · objavljeno 25. 11.",
      txHash: "0x44ad7e0c9b2f61a3d5e7c9b1a3f5d7e9c1b3a5d7f9e1c3b5a7d9f1e3c5a719c3",
    },
    {
      name: "Izvjestaj_procjene_1039.pdf",
      meta: "2,8 MB · predano 27. 11.",
      txHash: "0x7f02c4e6a8b0d2f4a6c8e0b2d4f6a8c0e2b4d6f8a0c2e4b6d8f0a2c4e6b8be55",
    },
  ],
  proposedAssessorPercent: 60,
};

/** Current platform fee (basis points), as configured in Postavke platforme. */
export const PLATFORM_FEE_BPS = 1000;

/* ------------------------------------------------------------------ Platform settings */

export const SAVED_PLATFORM_SETTINGS: { fee: string; treasury: string; windows: WindowValues } = {
  fee: "10 %",
  treasury: "0x5e21b0c4d6e8f0a2b4c6d8e0f2a4b6c8d0a7c0d4",
  windows: { wave: "1 min", accept: "5 min", report: "3 min", autoRelease: "2 min" },
};

/* ------------------------------------------------------------------ Registry (simulated) */

/** Main Registry criterion per vehicle category; vessels (bits 7–13) use length + power. */
const CATEGORY_CRITERIA: Record<number, CriterionKind[]> = {
  0: ["powerKw"],
  1: ["payloadT"],
  2: ["displacementCm3"],
  3: ["seats"],
  4: ["payloadT"],
  5: ["powerKw"],
  6: ["powerKw"],
};

/** Credential categories in bit order, with homologation code and main criterion per category. */
export const REGISTRY_CATEGORIES: RegistryCategory[] = ASSET_CATEGORIES.map((c) => ({
  bit: c.bit,
  label: c.label,
  icon: c.icon,
  code: c.code,
  criteria: CATEGORY_CRITERIA[c.bit] ?? ["lengthM", "powerKw"],
}));

export type OwnershipCredentialStatus = "claimed" | "awaiting";

export interface OwnershipCredential {
  id: string;
  clientAddress: `0x${string}`;
  categoryBit: number;
  criteria: string;
  validUntil: string;
  status: OwnershipCredentialStatus;
}

export const OWNERSHIP_CREDENTIALS: OwnershipCredential[] = [
  {
    id: "oc-1",
    clientAddress: "0x3f2a91c0b5e7d9f1a3c5e7b9d1f3a5c7e9d79a2c",
    categoryBit: 0,
    criteria: "M1 · 85 kW",
    validUntil: "31. 12. 2026.",
    status: "claimed",
  },
  {
    id: "oc-2",
    clientAddress: "0x3f2a91c0b5e7d9f1a3c5e7b9d1f3a5c7e9d79a2c",
    categoryBit: 7,
    criteria: "7,5 m · 40 kW",
    validUntil: "31. 12. 2026.",
    status: "claimed",
  },
  {
    id: "oc-3",
    clientAddress: "0x9c11e3a5c7b9d1f3e5a7c9b1d3f5e7a9c1b37b20",
    categoryBit: 1,
    criteria: "N2 · nosivost 8 t",
    validUntil: "30. 6. 2027.",
    status: "awaiting",
  },
  {
    id: "oc-4",
    clientAddress: "0x52e8a0c2e4b6d8f0a2c4e6b8d0f2a4c6e8b00c19",
    categoryBit: 2,
    criteria: "L · 650 cm³",
    validUntil: "15. 3. 2027.",
    status: "awaiting",
  },
];

export const OWNERSHIP_STATUS_LABEL: Record<OwnershipCredentialStatus, string> = {
  claimed: "Preuzet",
  awaiting: "Čeka preuzimanje",
};

export const SEPOLIA_TX_URL = "https://sepolia.etherscan.io/tx/";
