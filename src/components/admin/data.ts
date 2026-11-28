/**
 * Typed demo fixtures for the Super Admin screens, matching the Figma content.
 * Replace with Server Actions / Prisma queries once the admin APIs exist.
 */
import { ASSET_CATEGORIES } from "@/components/domain";
import { meurc, type CriterionKind, type RegistryCategory, type WindowValues } from "./logic";

/* ------------------------------------------------------------------ Assessor applications */

export type AssessorApplicationStatus = "pending" | "approved" | "rejected";

export interface AssessorApplication {
  id: string;
  name: string;
  email: string;
  /** Short category summary for the table. */
  categoriesShort: string;
  /** Full category list for the detail card. */
  categoriesFull: string;
  location: string;
  baseAddress: string;
  phone: string;
  licenceNumber: string;
  walletAddress: `0x${string}`;
  submittedOn: string;
  submittedOnFull: string;
  licenceFile: { name: string; meta: string };
  status: AssessorApplicationStatus;
}

export const ASSESSOR_APPLICATIONS: AssessorApplication[] = [
  {
    id: "app-ivana-horvat",
    name: "Ivana Horvat",
    email: "ivana.horvat@primjer.hr",
    categoriesShort: "Osobni, teretna",
    categoriesFull: "Osobni automobili (M1), teretna vozila (N1–N3)",
    location: "Zagreb",
    baseAddress: "Ozaljska 93, Zagreb",
    phone: "+385 91 555 0142",
    licenceNumber: "HKPS-2024-0815",
    walletAddress: "0x71b4c2d09a5e1f3b6c7d8e9f0a1b2c3d4e5fe03d",
    submittedOn: "26. 11.",
    submittedOnFull: "26. 11. 2026.",
    licenceFile: { name: "Licenca_HKPS_2024.pdf", meta: "1,1 MB · učitano 26. 11." },
    status: "pending",
  },
  {
    id: "app-ante-peric",
    name: "Ante Perić",
    email: "ante.peric@primjer.hr",
    categoriesShort: "Brodice, jedrilice",
    categoriesFull: "Brodice do 15 m, jedrilice",
    location: "Split",
    baseAddress: "Put Firula 12, Split",
    phone: "+385 98 210 4471",
    licenceNumber: "HKPS-2023-0412",
    walletAddress: "0x5a9e3b1c7d2f4e6a8b0c1d2e3f4a5b6c7d8e19a4",
    submittedOn: "27. 11.",
    submittedOnFull: "27. 11. 2026.",
    licenceFile: { name: "Licenca_Peric_2023.pdf", meta: "0,9 MB · učitano 27. 11." },
    status: "pending",
  },
  {
    id: "app-marija-kovac",
    name: "Marija Kovač",
    email: "m.kovac@primjer.hr",
    categoriesShort: "Osobni, motocikli",
    categoriesFull: "Osobni automobili (M1), motocikli (L)",
    location: "Rijeka",
    baseAddress: "Krešimirova 40, Rijeka",
    phone: "+385 95 377 9012",
    licenceNumber: "HKPS-2025-0133",
    walletAddress: "0x2c4e6a8b0d1f3a5c7e9b2d4f6a8c0e1b3d5f7c22",
    submittedOn: "27. 11.",
    submittedOnFull: "27. 11. 2026.",
    licenceFile: { name: "Licenca_Kovac_2025.pdf", meta: "1,4 MB · učitano 27. 11." },
    status: "pending",
  },
  {
    id: "app-tomislav-juric",
    name: "Tomislav Jurić",
    email: "t.juric@primjer.hr",
    categoriesShort: "Teretna, priključna",
    categoriesFull: "Teretna vozila (N1–N3), priključna vozila (O)",
    location: "Osijek",
    baseAddress: "Vukovarska 210, Osijek",
    phone: "+385 91 640 2288",
    licenceNumber: "HKPS-2022-0907",
    walletAddress: "0x8d0f2b4c6e8a1c3e5b7d9f1a3c5e7b9d1f3a5c71",
    submittedOn: "28. 11.",
    submittedOnFull: "28. 11. 2026.",
    licenceFile: { name: "Licenca_Juric_2022.pdf", meta: "1,0 MB · učitano 28. 11." },
    status: "pending",
  },
  {
    id: "app-luka-novak",
    name: "Luka Novak",
    email: "luka.novak@primjer.hr",
    categoriesShort: "Osobni, autobusi",
    categoriesFull: "Osobni automobili (M1), autobusi (M2/M3)",
    location: "Zagreb",
    baseAddress: "Ilica 145, Zagreb",
    phone: "+385 99 120 5530",
    licenceNumber: "HKPS-2021-0318",
    walletAddress: "0x3b5d7f9a1c3e5a7c9e1b3d5f7a9c1e3b5d7f0b18",
    submittedOn: "20. 11.",
    submittedOnFull: "20. 11. 2026.",
    licenceFile: { name: "Licenca_Novak_2021.pdf", meta: "1,2 MB · učitano 20. 11." },
    status: "approved",
  },
  ...(
    [
      ["Petra Babić", "petra.babic@primjer.hr", "Osobni, motocikli", "Zadar", "18. 11."],
      ["Marko Kovačević", "m.kovacevic@primjer.hr", "Teretna, priključna", "Varaždin", "14. 11."],
      ["Ana Jurić", "ana.juric@primjer.hr", "Osobni, specijalna", "Pula", "10. 11."],
      ["Davor Šarić", "davor.saric@primjer.hr", "Brodice, jahte, jedrilice", "Šibenik", "6. 11."],
      ["Ivan Matić", "ivan.matic@primjer.hr", "Osobni", "Karlovac", "2. 11."],
    ] as const
  ).map(
    ([name, email, categoriesShort, location, submittedOn], i): AssessorApplication => ({
      id: `app-approved-${i}`,
      name,
      email,
      categoriesShort,
      categoriesFull: categoriesShort,
      location,
      baseAddress: location,
      phone: "+385 91 000 0000",
      licenceNumber: `HKPS-2024-0${200 + i}`,
      walletAddress: `0x${(i + 1).toString(16).padStart(2, "0").repeat(20)}` as `0x${string}`,
      submittedOn,
      submittedOnFull: `${submittedOn} 2026.`,
      licenceFile: { name: `Licenca_${i + 1}.pdf`, meta: `1,0 MB · učitano ${submittedOn}` },
      status: "approved",
    })
  ),
  {
    id: "app-goran-bozic",
    name: "Goran Božić",
    email: "goran.bozic@primjer.hr",
    categoriesShort: "Gospodarska plovila",
    categoriesFull: "Gospodarska plovila",
    location: "Dubrovnik",
    baseAddress: "Obala S. Radića 8, Dubrovnik",
    phone: "+385 98 455 7710",
    licenceNumber: "—",
    walletAddress: "0x9e1a3c5b7d9f1e3a5c7b9d1f3e5a7c9b1d3f5e60",
    submittedOn: "12. 11.",
    submittedOnFull: "12. 11. 2026.",
    licenceFile: { name: "Licenca_Bozic.pdf", meta: "0,4 MB · učitano 12. 11." },
    status: "rejected",
  },
];

/** Default validity offered when approving (Figma: 30. 6. 2027.). */
export const DEFAULT_CREDENTIAL_EXPIRY = "30. 6. 2027.";

/* ------------------------------------------------------------------ Assessors */

export type AssessorStatus = "active" | "expiring" | "revoked";

export interface CertifiedAssessor {
  id: string;
  name: string;
  /** Accusative form for Croatian copy ("Opozvati certifikat za Ivanu Horvat?"). */
  nameAccusative: string;
  email: string;
  categories: string;
  /** Accepted / offered Job invitations. */
  accepted: number;
  offered: number;
  completed: number;
  disputes: number;
  credentialExpiry: string;
  status: AssessorStatus;
  licenceNumber: string;
  walletAddress: `0x${string}`;
  /** Jobs currently in progress — returned to Clients if the Credential is revoked. */
  activeJobIds: number[];
}

export const CERTIFIED_ASSESSORS: CertifiedAssessor[] = [
  {
    id: "as-ivana-horvat",
    name: "Ivana Horvat",
    nameAccusative: "Ivanu Horvat",
    email: "ivana.horvat@primjer.hr",
    categories: "Osobni, teretna",
    accepted: 14,
    offered: 16,
    completed: 12,
    disputes: 0,
    credentialExpiry: "30. 6. 2027.",
    status: "active",
    licenceNumber: "HKPS-2024-0815",
    walletAddress: "0x71b4c2d09a5e1f3b6c7d8e9f0a1b2c3d4e5fe03d",
    activeJobIds: [1042, 1057],
  },
  {
    id: "as-luka-novak",
    name: "Luka Novak",
    nameAccusative: "Luku Novaka",
    email: "luka.novak@primjer.hr",
    categories: "Osobni",
    accepted: 22,
    offered: 25,
    completed: 20,
    disputes: 1,
    credentialExpiry: "20. 11. 2027.",
    status: "active",
    licenceNumber: "HKPS-2021-0318",
    walletAddress: "0x3b5d7f9a1c3e5a7c9e1b3d5f7a9c1e3b5d7f0b18",
    activeJobIds: [1061],
  },
  {
    id: "as-petra-babic",
    name: "Petra Babić",
    nameAccusative: "Petru Babić",
    email: "petra.babic@primjer.hr",
    categories: "Osobni, motocikli",
    accepted: 9,
    offered: 13,
    completed: 8,
    disputes: 0,
    credentialExpiry: "15. 3. 2027.",
    status: "active",
    licenceNumber: "HKPS-2024-0200",
    walletAddress: "0x0101010101010101010101010101010101010101",
    activeJobIds: [],
  },
  {
    id: "as-marko-kovacevic",
    name: "Marko Kovačević",
    nameAccusative: "Marka Kovačevića",
    email: "m.kovacevic@primjer.hr",
    categories: "Teretna, priključna",
    accepted: 6,
    offered: 11,
    completed: 5,
    disputes: 2,
    credentialExpiry: "31. 12. 2026.",
    status: "expiring",
    licenceNumber: "HKPS-2024-0201",
    walletAddress: "0x0202020202020202020202020202020202020202",
    activeJobIds: [1049],
  },
  {
    id: "as-ana-juric",
    name: "Ana Jurić",
    nameAccusative: "Anu Jurić",
    email: "ana.juric@primjer.hr",
    categories: "Osobni, specijalna",
    accepted: 17,
    offered: 18,
    completed: 15,
    disputes: 0,
    credentialExpiry: "1. 9. 2027.",
    status: "active",
    licenceNumber: "HKPS-2024-0202",
    walletAddress: "0x0303030303030303030303030303030303030303",
    activeJobIds: [],
  },
  {
    id: "as-davor-saric",
    name: "Davor Šarić",
    nameAccusative: "Davora Šarića",
    email: "davor.saric@primjer.hr",
    categories: "Brodice, jahte, jedrilice",
    accepted: 3,
    offered: 4,
    completed: 2,
    disputes: 0,
    credentialExpiry: "10. 10. 2027.",
    status: "active",
    licenceNumber: "HKPS-2024-0203",
    walletAddress: "0x0404040404040404040404040404040404040404",
    activeJobIds: [],
  },
  {
    id: "as-nikola-baric",
    name: "Nikola Barić",
    nameAccusative: "Nikolu Barića",
    email: "n.baric@primjer.hr",
    categories: "Osobni",
    accepted: 4,
    offered: 9,
    completed: 3,
    disputes: 3,
    credentialExpiry: "1. 2. 2027.",
    status: "revoked",
    licenceNumber: "HKPS-2023-0099",
    walletAddress: "0x0505050505050505050505050505050505050505",
    activeJobIds: [],
  },
];

export const ASSESSOR_STATUS_LABEL: Record<AssessorStatus, string> = {
  active: "Aktivan",
  expiring: "Istječe uskoro",
  revoked: "Opozvan",
};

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

const CATEGORY_EXTRA: Record<number, { code?: string; criteria: CriterionKind[] }> = {
  0: { code: "M1", criteria: ["powerKw"] },
  1: { code: "N1", criteria: ["payloadT"] },
  2: { code: "N2", criteria: ["payloadT"] },
  3: { code: "L", criteria: ["displacementCm3"] },
  4: { code: "M2/M3", criteria: ["seats"] },
  5: { code: "O", criteria: ["payloadT"] },
  6: { criteria: ["powerKw"] },
  7: { code: "G", criteria: ["powerKw"] },
};

/** Credential categories in bit order, with homologation code and main criterion per category. */
export const REGISTRY_CATEGORIES: RegistryCategory[] = ASSET_CATEGORIES.map((c) => ({
  bit: c.bit,
  label: c.label,
  icon: c.icon,
  ...(CATEGORY_EXTRA[c.bit] ?? { criteria: ["lengthM", "powerKw"] as CriterionKind[] }),
}));

export type OwnershipCredentialStatus = "claimed" | "awaiting";

export interface OwnershipCredential {
  id: string;
  owner: `0x${string}`;
  categoryBit: number;
  criteria: string;
  validUntil: string;
  status: OwnershipCredentialStatus;
}

export const OWNERSHIP_CREDENTIALS: OwnershipCredential[] = [
  {
    id: "oc-1",
    owner: "0x3f2a91c0b5e7d9f1a3c5e7b9d1f3a5c7e9d79a2c",
    categoryBit: 0,
    criteria: "M1 · 85 kW",
    validUntil: "31. 12. 2026.",
    status: "claimed",
  },
  {
    id: "oc-2",
    owner: "0x3f2a91c0b5e7d9f1a3c5e7b9d1f3a5c7e9d79a2c",
    categoryBit: 8,
    criteria: "7,5 m · 40 kW",
    validUntil: "31. 12. 2026.",
    status: "claimed",
  },
  {
    id: "oc-3",
    owner: "0x9c11e3a5c7b9d1f3e5a7c9b1d3f5e7a9c1b37b20",
    categoryBit: 2,
    criteria: "N2 · nosivost 8 t",
    validUntil: "30. 6. 2027.",
    status: "awaiting",
  },
  {
    id: "oc-4",
    owner: "0x52e8a0c2e4b6d8f0a2c4e6b8d0f2a4c6e8b00c19",
    categoryBit: 3,
    criteria: "L · 650 cm³",
    validUntil: "15. 3. 2027.",
    status: "awaiting",
  },
];

export const OWNERSHIP_STATUS_LABEL: Record<OwnershipCredentialStatus, string> = {
  claimed: "Preuzet",
  awaiting: "Čeka preuzimanje",
};

/** Registry EdDSA (BabyJubJub) public key, shortened as in Figma. */
export const REGISTRY_PUBLIC_KEY = {
  ax: "0x0b7e5c1d9a3f7e2b4c6d8e0f1a3b5c7d9e1f3a5b7c9d1e3f5a7b9c1d3e5f41c2",
  ay: "0x22d9a1c3e5f7b9d1a3c5e7f9b1d3a5c7e9f1b3d5a7c9e1f3b5d7a9c1e3f5f08a",
};

export const SEPOLIA_TX_URL = "https://sepolia.etherscan.io/tx/";
